import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { saveRemitente } from "./save";
import { getRemitentes } from "./get";
import { updateRemitente } from "./update";
import { JsonError, MissingFieldException } from "../shared/Validators";

const ddbClient = new DynamoDBClient({});
async function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> {
  let responseApi: APIGatewayProxyResult = {
    statusCode: 0,
    body: ""
  };
  try {
    switch (event.httpMethod) {
      case 'GET':
        responseApi = await getRemitentes(event, ddbClient);
        break;
      case 'POST':
        responseApi = await saveRemitente(event, ddbClient);
        break;
      case 'PUT':
        responseApi = await updateRemitente(event, ddbClient);
        break;
    }
    return {
      ...responseApi,
      headers: {
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
      }
    };
  } catch (error) {
    console.error("Error: ", error);
    if (error instanceof MissingFieldException) {
      return { statusCode: 400, body: JSON.stringify(error.message) };
    }
    if (error instanceof JsonError) {
      return { statusCode: 400, body: JSON.stringify(error.message) };
    }
    return { statusCode: 500, body: JSON.stringify(error.message) };
  }
}

export { handler };
