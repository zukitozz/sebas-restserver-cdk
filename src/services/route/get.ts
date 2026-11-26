import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { ScanCommandOutput, QueryCommandInput, GetCommandOutput } from "@aws-sdk/lib-dynamodb";

export async function getRoutes(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    if(event.queryStringParameters){
        if ('id' in event.queryStringParameters) {
            const id = event.queryStringParameters.id;
            const params = {
                TableName: process.env.TABLE_ROUTES || '',
                Key: { id }
            }
            const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
            if(!result.Item){
                return {
                    statusCode: 404,
                    body: JSON.stringify(`Route with id ${id} not found`)
                }
            }
            return {
                statusCode: 200,
                body: JSON.stringify(result.Item)
            }
        } else {
            const exclusiveStartKey = event.queryStringParameters.start;
            const limit = event.queryStringParameters.limit;
            const tenant_id = event.queryStringParameters.tenant_id;
            const params: QueryCommandInput = {
                TableName: process.env.TABLE_ROUTES || '',
                ScanIndexForward: true,
                Limit: limit ? +limit : 10,
                // Multi-empresa: cada transportista solo ve/lista sus propias
                // rutas. Rutas viejas sin tenant_id (previas a esta migración)
                // no matchean ningún filtro y quedan invisibles para todos —
                // hay que reasignarlas a mano vía PUT /route si hace falta.
                ...(tenant_id ? { FilterExpression: 'tenant_id = :tenant_id', ExpressionAttributeValues: { ':tenant_id': tenant_id } } : {}),
            };
            if (exclusiveStartKey) {
                try {
                    params.ExclusiveStartKey = JSON.parse(exclusiveStartKey);
                } catch (e) {
                    return {
                        statusCode: 400,
                        body: JSON.stringify('Invalid start key format' + e)
                    };
                }
            };
            const result = await DynamoSupport.callSingleOperation(ddbClient, 'scan', params) as any;
            return {
                statusCode: 200,
                body: JSON.stringify({
                    items: result,
                    ...(result.LastEvaluatedKey ? { lastEvaluatedKey: result.LastEvaluatedKey } : {})
                })
            };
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