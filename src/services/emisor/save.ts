import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoSupport } from "../../supports/dynamo.support";
import { PutCommandOutput } from "@aws-sdk/lib-dynamodb";
import { parseJSON } from "../shared/Utils";
import { MissingFieldException } from "../shared/Validators";
import { IEmisor } from "../../interfaces";

// Registra una empresa transportista/emisora (el "dueño" de una instancia de
// la app) con sus credenciales de Mifact/SUNAT — a partir de acá puede
// emitir su propia Guía de Remisión Transportista y Factura de Flete.
// `numero_documento` (RUC) es la clave y también el tenant_id que se debe
// configurar en Cognito (`custom:tenant_id`) para los usuarios de esa
// empresa. Al igual que /remitente, acá sí se acepta `token_mifact` en el
// body — la respuesta nunca lo devuelve.
export async function saveEmisor(event: APIGatewayProxyEvent, ddbClient: DynamoDBClient): Promise<APIGatewayProxyResult> {
    const body = parseJSON(event.body) as Partial<IEmisor>;

    if (!body.numero_documento) throw new MissingFieldException('numero_documento');
    if (!body.razon_social) throw new MissingFieldException('razon_social');
    if (!body.token_mifact) throw new MissingFieldException('token_mifact');

    const ahora = new Date().toLocaleString('sv-SE', { timeZone: 'America/Lima' });
    const item: IEmisor = {
        tipo_documento: body.tipo_documento || '6',
        numero_documento: body.numero_documento,
        razon_social: body.razon_social,
        nombre_comercial: body.nombre_comercial || body.razon_social,
        direccion: body.direccion || '',
        ubigeo: body.ubigeo || '',
        correo: body.correo || '',
        token_mifact: body.token_mifact,
        activo: body.activo ?? true,
        fecha_creacion: ahora,
        fecha_actualizacion: ahora,
    };

    const params = {
        TableName: process.env.TABLE_EMISORES || '',
        Item: { ...item }
    };
    await DynamoSupport.callSingleOperation(ddbClient, 'put', params) as PutCommandOutput;

    const { token_mifact, ...sinToken } = item;
    return {
        statusCode: 201,
        body: JSON.stringify(sinToken)
    };
}
