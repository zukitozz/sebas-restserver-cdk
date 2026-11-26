import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput, ScanCommandOutput, QueryCommandInput } from "@aws-sdk/lib-dynamodb";

export async function getBillings(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    if(event.queryStringParameters){
        if ('id' in event.queryStringParameters) {
            const id = event.queryStringParameters.id;
            const params = {
                TableName: process.env.TABLE_NAME || '',
                Key: { id }
            }
            // `callSingleOperation(..., 'get', ...)` devuelve el GetCommandOutput
            // crudo (`.Item`, singular) — no `.Items`. Con `.Items` esto tiraba
            // TypeError siempre (`Cannot read properties of undefined`), y el
            // handler lo devolvía como 500 en cada GET /billing?id=X.
            const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
            if(!result.Item){
                return {
                    statusCode: 404,
                    body: JSON.stringify(`Billing with id ${id} not found`)
                }
            }
            return {
                statusCode: 200,
                body: JSON.stringify(result.Item)
            }
        }else if('fecha_emision' in event.queryStringParameters){
            const fecha_emision = event.queryStringParameters.fecha_emision;
            const role = event.queryStringParameters.role;
            const exclusiveStartKey = event.queryStringParameters.start;
            const limit = event.queryStringParameters.limit;
            // Roles con visibilidad completa (ven los 3 documentos, incluida
            // la Factura de Flete con montos): 'authenticated' (portal web) +
            // los roles móviles que manejan facturación. 'propietario' y
            // 'admin' se eliminaron como roles (fusionados en 'emisor');
            // 'super_admin' queda como único nivel administrativo.
            // chofer/transportista_externo quedan restringidos a
            // visibilidad_administrador = 0 (solo GRE, sin montos).
            const rolesVisibilidadCompleta = ['authenticated', 'emisor', 'super_admin'];
            const visibilidadCompleta = role ? rolesVisibilidadCompleta.includes(role) : false;
            const ExpressionAttributeValues = visibilidadCompleta?{':fecha_emision': fecha_emision}:{':fecha_emision': fecha_emision,':visibilidad_administrador': 0};
            const params: QueryCommandInput = {
                TableName: process.env.TABLE_NAME || '',
                IndexName: `${visibilidadCompleta?'fecha_emision_index':'fecha_emision_visibilidad_administrador'}`,
                KeyConditionExpression: `fecha_emision = :fecha_emision${visibilidadCompleta? '' : ' AND visibilidad_administrador = :visibilidad_administrador'}`,
                ExpressionAttributeValues,
                ScanIndexForward: true,
                Limit: limit ? parseInt(limit) : 10
            };
            if (exclusiveStartKey) {
                try {
                    params.ExclusiveStartKey = JSON.parse(exclusiveStartKey);
                } catch (e) {
                    return {
                        statusCode: 400,
                        body: JSON.stringify('Invalid start key format')
                    };
                }
            };
            const result = await DynamoSupport.callSingleOperation(ddbClient, 'query', params) as any;
            if(!result.Items || result.Items.length === 0){
                return {
                    statusCode: 404,
                    body: JSON.stringify(`Billing with fecha_emision ${fecha_emision} not found`)
                }
            }
            return {
                statusCode: 200,
                body: JSON.stringify({
                    items: result.Items,
                    ...(result.LastEvaluatedKey ? { lastEvaluatedKey: result.LastEvaluatedKey } : {})
                })
            };
        }else{
            return {
                statusCode: 400,
                body: JSON.stringify('ID not found')
            }
        }
    }else{
        const params = {
            TableName: process.env.TABLE_NAME || '',
            Limit: 10
        };
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'scan', params) as ScanCommandOutput;
        return {
            statusCode: 201,
            body: JSON.stringify(result)
        }
    }
}