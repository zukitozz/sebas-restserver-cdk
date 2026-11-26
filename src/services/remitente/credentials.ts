import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IRemitente } from "../../interfaces";

// Uso EXCLUSIVAMENTE interno (Lambda de envío programado → SUNAT/Mifact).
// A diferencia de get.ts, esta función SÍ devuelve el token_mifact — nunca
// se debe usar desde un handler HTTP expuesto al público. Es una llamada
// directa a DynamoDB, no pasa por el endpoint /remitente.
export async function getRemitenteCredenciales(
    ruc: string,
    ddbClient: DynamoDBClient
): Promise<IRemitente | null> {
    const params = {
        TableName: process.env.TABLE_REMITENTES || '',
        Key: { numero_documento: ruc }
    };
    const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
    return (result.Item as IRemitente) ?? null;
}
