import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IRemitente } from "../../interfaces";

// IMPORTANTE: este endpoint es público (el backend no tiene autenticación en
// ningún módulo, ver notas del resto del proyecto). `token_mifact` es una
// credencial real de Mifact/SUNAT — nunca debe salir de acá hacia un cliente
// móvil. Por eso `sinToken` se aplica siempre, tanto en el detalle como en
// el listado, sin excepción.
function sinToken(item: IRemitente): Omit<IRemitente, 'token_mifact'> {
    const { token_mifact, ...resto } = item;
    return resto;
}

export async function getRemitentes(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    // La clave de la tabla es el RUC (`numero_documento`) — es el dato con el
    // que siempre se va a buscar (desde la app, o desde el envío a SUNAT).
    if (event.queryStringParameters && 'numero_documento' in event.queryStringParameters) {
        const numero_documento = event.queryStringParameters.numero_documento;
        const params = {
            TableName: process.env.TABLE_REMITENTES || '',
            Key: { numero_documento }
        };
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
        if (!result.Item) {
            return {
                statusCode: 404,
                body: JSON.stringify(`Remitente with RUC ${numero_documento} not found`)
            };
        }
        return {
            statusCode: 200,
            body: JSON.stringify(sinToken(result.Item as IRemitente))
        };
    }

    const params = {
        TableName: process.env.TABLE_REMITENTES || '',
        Limit: 100
    };
    const result = await DynamoSupport.callSingleOperation(ddbClient, 'scan', params) as IRemitente[];
    return {
        statusCode: 200,
        body: JSON.stringify(result.map(sinToken))
    };
}
