import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput } from "@aws-sdk/lib-dynamodb";
import { IEmisor } from "../../interfaces";

// Uso EXCLUSIVAMENTE interno (Lambda de envío programado → SUNAT/Mifact, vía
// api.mifact.ts en createBilling/createGuia). Igual que
// remitente/credentials.ts: esta función SÍ devuelve el token_mifact, nunca
// se debe usar desde un handler HTTP expuesto al público.
export async function getEmisorCredenciales(
    ruc: string,
    ddbClient: DynamoDBClient
): Promise<IEmisor | null> {
    if (!ruc) return null;
    const params = {
        TableName: process.env.TABLE_EMISORES || '',
        Key: { numero_documento: ruc }
    };
    const result = await DynamoSupport.callSingleOperation(ddbClient, 'get', params) as GetCommandOutput;
    return (result.Item as IEmisor) ?? null;
}
