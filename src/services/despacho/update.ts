import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { GetCommandOutput, UpdateCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { MissingFieldException } from "../shared/Validators";
import { IDespacho } from "../../interfaces";

// Update genérico: a diferencia de /billing o /route (que solo tocan un
// puñado de campos fijos), un despacho lo actualizan distintos roles con
// distintos subconjuntos de campos (transportista completa transportista/
// conductor/vehiculo/estado; emisor completa numeraciones + estado; chofer
// solo cambia estado). Por eso el UpdateExpression se arma dinámicamente a
// partir de lo que venga en el body, en vez de tener una lista fija.
export async function updateDespacho(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {
    const body = parseJSON(event.body) as Partial<IDespacho> & { id?: string };
    // `fecha_actualizacion` se excluye acá porque el servidor SIEMPRE la
    // vuelve a fijar más abajo con la hora actual. Si el cliente también la
    // manda (pasa siempre que se actualiza el despacho completo, ej. al
    // marcarlo EMITIDO — `IDespacho.fecha_actualizacion` no es opcional),
    // el mismo atributo terminaba dos veces en el mismo UpdateExpression
    // (una vez como #f{i} del cliente, otra como #fecha_actualizacion fija),
    // y DynamoDB lo rechazaba con "ValidationException: Two document paths
    // overlap". `fecha_creacion` se excluye por la misma lógica de fondo
    // (inmutable, fijada solo al crear) aunque no causaba el error.
    const { id, fecha_actualizacion, fecha_creacion, ...fields } = body;

    if (!id) throw new MissingFieldException('id');

    const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
        return {
            statusCode: 400,
            body: JSON.stringify('No fields to update')
        };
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

    // `fecha_actualizacion` siempre se refresca en el servidor.
    attributeNames['#fecha_actualizacion'] = 'fecha_actualizacion';
    attributeValues[':fecha_actualizacion'] = new Date().toLocaleString('sv-SE', { timeZone: 'America/Lima' });
    setClauses.push('#fecha_actualizacion = :fecha_actualizacion');

    const params = {
        TableName: process.env.TABLE_DESPACHOS || '',
        Key: { id },
        UpdateExpression: `SET ${setClauses.join(', ')}`,
        ExpressionAttributeNames: attributeNames,
        ExpressionAttributeValues: attributeValues,
        ConditionExpression: 'attribute_exists(id)',
        ReturnValues: 'ALL_NEW',
    };

    try {
        const result = await DynamoSupport.callSingleOperation(ddbClient, 'update', params) as UpdateCommandOutput;
        return {
            statusCode: 200,
            body: JSON.stringify(result.Attributes)
        };
    } catch (error: any) {
        if (error?.details?.includes('ConditionalCheckFailed') || error?.message === 'ConditionalCheckFailedException') {
            return {
                statusCode: 404,
                body: JSON.stringify(`Despacho with id ${id} not found`)
            };
        }
        throw error;
    }
}
