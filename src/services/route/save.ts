import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { PutCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { Route } from "../../model/route";
import { EstadoRegistro } from "../../supports/app.constant";


export async function saveRoute(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {

    const route = parseJSON(event.body);

    // Las rutas no deberían repetirse: mismo origen+destino para la misma
    // empresa (tenant_id) ya tiene una ruta activa registrada. Se valida acá
    // (no solo del lado del cliente) porque esto también se llama
    // automáticamente al aprobar un despacho sin ruta previa — dos
    // aprobaciones casi simultáneas para la misma combinación podrían, si
    // no, crear dos filas duplicadas.
    const existentes = await DynamoSupport.scanAll(ddbClient, {
        TableName: process.env.TABLE_ROUTES || '',
        FilterExpression: 'tenant_id = :tenant_id AND origen.#id = :origen_id AND destino.numero_documento = :destino_ruc AND estado = :activo',
        ExpressionAttributeNames: { '#id': 'id' },
        ExpressionAttributeValues: {
            ':tenant_id': route.tenant_id ?? null,
            ':origen_id': route.origen?.id,
            ':destino_ruc': route.destino?.numero_documento,
            ':activo': EstadoRegistro.ACTIVO,
        },
    });
    if (existentes.length > 0) {
        return {
            statusCode: 409,
            body: JSON.stringify({
                message: 'Ya existe una ruta registrada para ese origen y destino',
                route: existentes[0],
            })
        };
    }

    const saveRoute = new Route(route.origen, route.destino, route.precio_galon, route.tenant_id);
    const params = {
        TableName: process.env.TABLE_ROUTES || '',
        Item: {
            ...saveRoute
        }
    }
    await DynamoSupport.callSingleOperation(ddbClient, 'put', params) as PutCommandOutput;
    return {
        statusCode: 201,
        body: JSON.stringify({
            message: 'Route saved successfully',
            route
        })
    }

}
