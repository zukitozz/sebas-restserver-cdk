import { Stack, StackProps } from 'aws-cdk-lib';
import { AttributeType, ITable, Table  } from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';
import { getSuffixfromStack } from '../Utils';


export class DataStack extends Stack {
  public readonly spacesTable: ITable;
  public readonly seriesTable: ITable;
  public readonly routesTable: ITable;
  public readonly despachosTable: ITable;
  public readonly remitentesTable: ITable;
  public readonly emisoresTable: ITable;
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);
    const suffix = getSuffixfromStack(this);
    this.spacesTable = new Table(this, 'SpacesTable', {
      partitionKey: {
        name: 'id',
        type: AttributeType.STRING
      },
      tableName: `SpaceTable-${suffix}`
    })   
    this.seriesTable = new Table(this, 'SeriesTable', {
      partitionKey: {
        name: 'serie',
        type: AttributeType.STRING
      },
      tableName: `SeriesTable-${suffix}`
    })
    this.routesTable = new Table(this, 'RoutesTable', {
      partitionKey: {
        name: 'id',
        type: AttributeType.STRING
      },
      tableName: `RoutesTable`
    })
    this.despachosTable = new Table(this, 'DespachosTable', {
      partitionKey: {
        name: 'id',
        type: AttributeType.STRING
      },
      tableName: `DespachosTable`
    })
    // Clave = RUC (numero_documento): así el lookup de credenciales al
    // emitir la Guía Remitente es un GetItem directo, sin scan.
    this.remitentesTable = new Table(this, 'RemitentesTable', {
      partitionKey: {
        name: 'numero_documento',
        type: AttributeType.STRING
      },
      tableName: `RemitentesTable`
    })
    // Empresas transportistas/emisoras (multi-tenant). Clave = RUC
    // (numero_documento), que es también el tenant_id: mismo valor que se
    // configura en el atributo Cognito custom:tenant_id de cada usuario.
    this.emisoresTable = new Table(this, 'EmisoresTable', {
      partitionKey: {
        name: 'numero_documento',
        type: AttributeType.STRING
      },
      tableName: `EmisoresTable`
    })
  }
}
