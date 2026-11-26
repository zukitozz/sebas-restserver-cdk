import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { JsonError, MissingFieldException } from "../shared/Validators";
import { UpdateCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IBilling } from "../../interfaces";
import { createOrderApiMiFact } from "../../supports/api.mifact";

const ddbClient = new DynamoDBClient({});

// Envía UN comprobante a Mifact/SUNAT y actualiza su etapa. Aislado en su
// propia función para poder recorrer varios comprobantes por invocación sin
// que un error en uno interrumpa a los demás.
async function procesarComprobante(comprobante: IBilling): Promise<{ id?: string; hasErrorMiFact: boolean; messageMiFact: string }> {
  const { id } = comprobante as any;
  const tipo = (comprobante as any).tipo_comprobante;
  const ruc = (comprobante as any).ruc;
  console.log(`[process] Procesando comprobante id=${id} tipo=${tipo} ruc=${ruc}`);

  const { hasErrorMiFact, messageMiFact, bodyRequest, response } = await createOrderApiMiFact(comprobante, ddbClient);

  console.log(`[process] Resultado id=${id} tipo=${tipo} hasErrorMiFact=${hasErrorMiFact} messageMiFact=${messageMiFact}`);
  if (hasErrorMiFact) {
    // Se loguea completo (body enviado + lo que contestó Mifact, si contestó
    // algo) para poder diagnosticar sin tener que ir a Dynamo — bodyRequest
    // puede venir null si el error fue antes de armar el request (ej. RUC
    // sin credenciales registradas en RemitentesTable).
    console.error(`[process] Error id=${id} tipo=${tipo} bodyRequest=${JSON.stringify(bodyRequest)} response=${JSON.stringify(response)}`);
  }

  const params = {
      TableName: process.env.TABLE_NAME || '',
      Key: { id },
      UpdateExpression: "SET enviado = :enviado, etapa = :etapa, body = :body, respuesta_mifact = :respuesta_mifact, intentos = intentos + :intentos",
      ExpressionAttributeValues: {
        ":enviado": !hasErrorMiFact,
        // Si Mifact devolvió error, el comprobante se queda en DISPATCH para
        // que el próximo ciclo (2 min) lo reintente, en vez de marcarlo SENT
        // por error (bug previo: se daba por enviado igual).
        ":etapa": hasErrorMiFact ? 'DISPATCH' : 'SENT',
        ":respuesta_mifact": response,
        ":body": bodyRequest,
        ":intentos": 1
      },
      ConditionExpression: "attribute_exists(id)",
      ReturnValues: "ALL_NEW",
  }
  await DynamoSupport.callSingleOperation(ddbClient, 'update', params) as UpdateCommandOutput;

  return { id, hasErrorMiFact, messageMiFact };
}

async function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> {
  try {
    const params = {
        TableName: process.env.TABLE_NAME || '',
        FilterExpression: 'etapa = :etapa',
        ExpressionAttributeValues: {
            ':etapa': 'DISPATCH'
        }
    };
    // OJO: acá se usa scanAll (pagina hasta el final) en vez de
    // callSingleOperation(...,'scan',...), que hacía un único ScanCommand y
    // podía dejar de ver ítems fuera de la primera "página" (~1MB) a medida
    // que la tabla crece, aunque cumplieran el FilterExpression.
    console.log(`[process] TABLE_NAME="${process.env.TABLE_NAME}" — escaneando comprobantes con etapa=DISPATCH`);
    const result = await DynamoSupport.scanAll(ddbClient, params);

    console.log(`[process] Scan etapa=DISPATCH encontró ${result.length} comprobante(s): ${JSON.stringify(
      (result as IBilling[]).map((c: any) => ({ id: c.id, tipo: c.tipo_comprobante, ruc: c.ruc, intentos: c.intentos }))
    )}`);

    if(result.length > 0){
      // Antes solo se procesaba result[0] (uno por invocación, cada 2 min).
      // Con la emisión inmediata desde la app (GRE-R + GRE-T + Factura de
      // una sola vez) eso generaba una cola creciente de "Por Enviar" en el
      // histórico. Ahora se procesan todos los comprobantes pendientes de
      // este ciclo, secuencialmente (Mifact no soporta envíos paralelos del
      // mismo emisor de forma segura) y sin que un error corte a los demás.
      const resultados = [];
      for (const comprobante of result as IBilling[]) {
        try {
          resultados.push(await procesarComprobante(comprobante));
        } catch (error: any) {
          resultados.push({ id: comprobante.id, hasErrorMiFact: true, messageMiFact: error?.message ?? 'Error no controlado' });
        }
      }

      const conError = resultados.filter((r) => r.hasErrorMiFact);
      return {
          statusCode: conError.length > 0 ? 207 : 201,
          body: JSON.stringify({ procesados: resultados.length, conError: conError.length, resultados })
      }
    } else {
      return {
        statusCode: 500,
        body: "No hay comprobantes pendientes de enviar.",
      }
    }
  }catch (error) {
    if(error instanceof MissingFieldException) {
      return {
        statusCode: 400, 
        body: JSON.stringify(error.message), 
      }
    }
    if(error instanceof JsonError) {
      return {
        statusCode: 400, 
        body: JSON.stringify(error.message), 
      }
    }    
    return {
      statusCode: 500, 
      body: JSON.stringify(error instanceof Error ? error.message : String(error)), 
    }    
  }
}

export { handler };