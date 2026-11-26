import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import CustomException from "./custom.exception";
import { DB_ERROR_MESSAGES } from "./error.constant";
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, ScanCommandOutput, UpdateCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";

export class DynamoSupport {
  /**
   * Scan que SÍ pagina hasta el final de la tabla (sigue LastEvaluatedKey).
   * `callSingleOperation(..., 'scan', ...)` hace un único ScanCommand y
   * descarta LastEvaluatedKey — como Scan lee como máximo ~1MB por llamada,
   * a medida que la tabla crece podría dejar de encontrar ítems que caen
   * fuera de esa primera página, aunque cumplan el FilterExpression. Usar
   * este método en los casos donde de verdad hace falta recorrer toda la
   * tabla (ej. el scan de comprobantes pendientes de envío a Mifact).
   */
  static async scanAll(ddbClient: DynamoDBClient, params: any): Promise<any[]> {
    const dynamoDb = DynamoDBDocumentClient.from(ddbClient);
    const items: any[] = [];
    let exclusiveStartKey: Record<string, any> | undefined = undefined;
    try {
      do {
        const response: ScanCommandOutput = await dynamoDb.send(new ScanCommand({ ...params, ExclusiveStartKey: exclusiveStartKey }));
        if (response.Items) items.push(...response.Items);
        exclusiveStartKey = response.LastEvaluatedKey;
      } while (exclusiveStartKey);
      return items;
    } catch (error: any) {
      console.error("Error DynamoSuport.scanAll: ", error);
      throw new CustomException({
        code: DB_ERROR_MESSAGES.CODE,
        httpStatus: 200,
        message: error.name,
        details: error.message
      });
    }
  }

  static async callSingleOperation(ddbClient: DynamoDBClient, action: string, params: any): Promise<any> {
    const dynamoDb = DynamoDBDocumentClient.from(ddbClient);
    try {
      switch (action) {
        case 'scan':
          const response: ScanCommandOutput = await dynamoDb.send(new ScanCommand(params));
          return response?.Items? response.Items : [];
        case 'get':
          return await dynamoDb.send(new GetCommand(params));
        case 'put':
          return await dynamoDb.send(new PutCommand(params));    
        case 'update':
          return await dynamoDb.send(new UpdateCommand(params));
        case 'query':
          return await dynamoDb.send(new QueryCommand(params));                           
      }
    } catch (error: any) {
      console.error("Error DynamoSuport: ", error);
      throw new CustomException({
        code: DB_ERROR_MESSAGES.CODE,
        httpStatus: 200,
        message: error.name,
        details: error.message
      });
    }
  }
}
