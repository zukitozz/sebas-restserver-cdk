import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IEmisor } from "../../interfaces";

// IMPORTANTE: este endpoint es público (el backend no tiene autenticación en
// ningún módulo). `token_mifact` es una credencial real de Mifact/SUNAT —
// nunca debe salir de acá hacia un cliente móvil. `sinToken` se aplica
// siempre, tanto en el detalle como en el listado.
function sinToken(item: IEmisor): Omit<IEmisor, 'token_mifact'> {
    const { token_mifact, ...resto } = item;
    return resto;
}

export async function getEmisores(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    // La clave de la tabla es el RUC (`numero_documento`) — es también el
    // tenant_id que trae el JWT (`custom:tenant_id`), así que la app siempre
    // busca "su" empresa por ese valor.
    if (event.queryStringParameters && 'numero_documento' in event.queryStringParameters) {
        const numero_documento = event.queryStringParameters.numero_documento;
        const params = {
            TableName: process.env.TABLE_EMISORES || '',
            Key: { numero_documento }
        };
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
        if (!result.Item) {
            return {
                statusCode: 404,
                body: JSON.stringify(`Emisor with RUC ${numero_documento} not found`)
            };
        }
        return {
            statusCode: 200,
            body: JSON.stringify(sinToken(result.Item as IEmisor))
        };
    }

    const params = {
        TableName: process.env.TABLE_EMISORES || '',
        Limit: 100
    };
    const result = await DynamoSupport.callSingleOperation(ddbClient, 'scan', params) as IEmisor[];
    return {
        statusCode: 200,
        body: JSON.stringify(result.map(sinToken))
    };
}
