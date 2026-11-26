import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { PutCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { MissingFieldException } from "../shared/Validators";
import { IRemitente } from "../../interfaces";

// Registra una empresa "remitente" (grifo destino) con sus credenciales de
// Mifact/SUNAT, para que pueda emitir su propia Guía de Remisión Remitente.
// A diferencia de get.ts, acá sí se acepta `token_mifact` en el body — es el
// único lugar donde se escribe. La respuesta NO lo devuelve.
export async function saveRemitente(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {
    const body = parseJSON(event.body) as Partial<IRemitente>;

    if (!body.numero_documento) throw new MissingFieldException('numero_documento');
    if (!body.razon_social) throw new MissingFieldException('razon_social');
    // token_mifact solo es obligatorio para grifos PROPIO (grupo, con
    // credenciales SUNAT). Un grifo EXTERNO no emite GRE-Remitente, así que
    // no tiene sentido pedirle un token.
    const tipo: IRemitente['tipo'] = body.tipo === 'EXTERNO' ? 'EXTERNO' : 'PROPIO';
    if (tipo === 'PROPIO' && !body.token_mifact) throw new MissingFieldException('token_mifact');

    const item: IRemitente = {
        tipo_documento: body.tipo_documento || '6',
        numero_documento: body.numero_documento,
        razon_social: body.razon_social,
        nombre_comercial: body.nombre_comercial || body.razon_social,
        direccion: body.direccion || '',
        ubigeo: body.ubigeo || '',
        correo: body.correo || '',
        telefono: body.telefono,
        token_mifact: body.token_mifact || '',
        tipo,
    };

    const params = {
        TableName: process.env.TABLE_REMITENTES || '',
        Item: { ...item }
    };
    await DynamoSupport.callSingleOperation(ddbClient, 'put', params) as PutCommandOutput;

    const { token_mifact, ...sinToken } = item;
    return {
        statusCode: 201,
        body: JSON.stringify(sinToken)
    };
}
