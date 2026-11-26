import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { UpdateCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { MissingFieldException } from "../shared/Validators";
import { IRemitente } from "../../interfaces";

// Update parcial (mismo patrón dinámico que despacho/update.ts). Permite
// rotar el token_mifact de una empresa ya registrada sin tener que reenviar
// todos los demás campos. Clave: numero_documento (RUC).
export async function updateRemitente(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {
    const body = parseJSON(event.body) as Partial<IRemitente>;
    const { numero_documento, ...fields } = body;

    if (!numero_documento) throw new MissingFieldException('numero_documento');

    const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
        return { statusCode: 400, body: JSON.stringify('No fields to update') };
    }

    const attributeNames: Record<string, string> = {};
    const attributeValues: Record<string, unknown> = {};
    const setClauses = entries.map(([key, value], i) => {
        const nameKey = `#f${i}`;
        const valueKey = `:v${i}`;
        attributeNames[nameKey] = key;
        attributeValues[valueKey] = value;
        return `${nameKey} = ${valueKey}`;
    });

    const params = {
        TableName: process.env.TABLE_REMITENTES || '',
        Key: { numero_documento },
        UpdateExpression: `SET ${setClauses.join(', ')}`,
        ExpressionAttributeNames: attributeNames,
        ExpressionAttributeValues: attributeValues,
        ConditionExpression: 'attribute_exists(numero_documento)',
        ReturnValues: 'ALL_NEW',
    };

    try {
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'update', params) as UpdateCommandOutput;
        const { token_mifact, ...sinToken } = (result.Attributes as IRemitente) || {};
        return { statusCode: 200, body: JSON.stringify(sinToken) };
    } catch (error: any) {
        if (error?.details?.includes('ConditionalCheckFailed') || error?.message === 'ConditionalCheckFailedException') {
            return { statusCode: 404, body: JSON.stringify(`Remitente with RUC ${numero_documento} not found`) };
        }
        throw error;
    }
}
