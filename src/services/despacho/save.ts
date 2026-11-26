import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { PutCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { MissingFieldException } from "../shared/Validators";
import { Despacho } from "../../model/despacho";
import { IDespacho } from "../../interfaces";

export async function saveDespacho(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {
    const body = parseJSON(event.body) as Partial<IDespacho>;

    if (!body.grifo_destino) throw new MissingFieldException('grifo_destino');
    if (!body.planta_origen) throw new MissingFieldException('planta_origen');
    if (!body.empresa_mayorista) throw new MissingFieldException('empresa_mayorista');
    if (!body.fecha_entrega) throw new MissingFieldException('fecha_entrega');
    if (!body.productos || body.productos.length === 0) throw new MissingFieldException('productos');

    const despacho = new Despacho(body);
    const params = {
        TableName: process.env.TABLE_DESPACHOS || '',
        Item: {
            ...despacho
        }
    };
    await DynamoSupport.callSingleOperation(ddbClient, 'put', params) as PutCommandOutput;

    return {
        statusCode: 201,
        body: JSON.stringify(despacho)
    };
}
