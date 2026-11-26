import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IDespacho } from "../../interfaces";

export async function getDespachos(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    if (event.queryStringParameters && 'id' in event.queryStringParameters) {
        const id = event.queryStringParameters.id;
        const params = {
            TableName: process.env.TABLE_DESPACHOS || '',
            Key: { id }
        };
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
        if (!result.Item) {
            return {
                statusCode: 404,
                body: JSON.stringify(`Despacho with id ${id} not found`)
            };
        }
        return {
            statusCode: 200,
            body: JSON.stringify(result.Item)
        };
    }

    // Lista filtrada opcionalmente por tenant_id y/o estado (uno o varios,
    // separados por coma: ?estado=EMITIDO,EN_TRANSITO,ENTREGADO).
    const tenantId = event.queryStringParameters?.tenant_id;
    const estadoParam = event.queryStringParameters?.estado;
    const limit = event.queryStringParameters?.limit;
    const exclusiveStartKey = event.queryStringParameters?.start;

    const filterExpressions: string[] = [];
    const attributeNames: Record<string, string> = {};
    const attributeValues: Record<string, string> = {};

    if (tenantId) {
        filterExpressions.push('#tenant_id = :tenant_id');
        attributeNames['#tenant_id'] = 'tenant_id';
        attributeValues[':tenant_id'] = tenantId;
    }
    if (estadoParam) {
        const estados = estadoParam.split(',').map((e) => e.trim()).filter(Boolean);
        const estadoKeys = estados.map((_, i) => `:estado${i}`);
        filterExpressions.push(`#estado IN (${estadoKeys.join(', ')})`);
        attributeNames['#estado'] = 'estado';
        estados.forEach((estado, i) => {
            attributeValues[`:estado${i}`] = estado;
        });
    }

    const params: any = {
        TableName: process.env.TABLE_DESPACHOS || '',
        Limit: limit ? parseInt(limit) : 50
    };
    if (filterExpressions.length > 0) {
        params.FilterExpression = filterExpressions.join(' AND ');
        params.ExpressionAttributeNames = attributeNames;
        params.ExpressionAttributeValues = attributeValues;
    }
    if (exclusiveStartKey) {
        try {
            params.ExclusiveStartKey = JSON.parse(exclusiveStartKey);
        } catch (e) {
            return {
                statusCode: 400,
                body: JSON.stringify('Invalid start key format')
            };
        }
    }

    // NOTA: `DynamoSupport.callSingleOperation(..., 'scan', ...)` devuelve
    // directamente el array de items (no un ScanCommandOutput con
    // LastEvaluatedKey) — así lo implementa el helper compartido. Por eso acá
    // se retorna el array tal cual, sin envolver en `{items: [...]}`, que es
    // el shape que ya espera `despacho.service.ts` del lado de la app móvil.
    const result = await DynamoSupport.callSingleOperation(ddbClient, 'scan', params) as IDespacho[];
    return {
        statusCode: 200,
        body: JSON.stringify(result)
    };
}
