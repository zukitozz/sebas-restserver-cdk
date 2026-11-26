import { Stack, StackProps } from 'aws-cdk-lib';
import { LambdaIntegration } from 'aws-cdk-lib/aws-apigateway';
import { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Code, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';
import { join } from 'path';
import { EventRule } from './EventRule';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';

interface LambdaStackProps extends StackProps {
    spacesTables: ITable;
    remitentesTables: ITable;
    emisoresTables: ITable;
    logRetention: number;
    apiMifact?: string;
    apiMifactGuia?: string;
    emisorRuc?: string;
    emisorToken?: string;
    emisorRazonSocial?: string;
    emisorNombreComercial?: string;
    emisorUbigeo?: string;
    emisorDireccion?: string;
    /** 'true' (default si no se setea) = ambiente de pruebas: todo envío a Mifact usa el RUC/TOKEN fijos de sandbox, sin importar el emisor real. 'false' = producción, usa emisorRuc/emisorToken (o el remitente real en GRE-Remitente). Ver api.mifact.ts. */
    mifactSandbox?: string;
}
export class LambdaScheduleStack extends Stack {

    public readonly moduleLambdaIntegration: LambdaIntegration
    public readonly name: String

    constructor(scope: Construct, id: string, module: string, props: LambdaStackProps) {
        super(scope, id, props);
        
        const moduleLambda = new NodejsFunction(this, `${module}Lambda`, {
            runtime: Runtime.NODEJS_LATEST,
            handler: 'handler',
            entry: (join(__dirname, '../..', 'services', 'billing', 'process.ts')),
            environment: {
                TABLE_NAME: props.spacesTables.tableName,
                TABLE_REMITENTES: props.remitentesTables.tableName,
                TABLE_EMISORES: props.emisoresTables.tableName,
                MIFACT_API: props.apiMifact || '',
                MIFACT_API_GUIA: props.apiMifactGuia || '',
                EMISOR_RUC: props.emisorRuc || '',
                EMISOR_TOKEN: props.emisorToken || '',
                EMISOR_RS: props.emisorRazonSocial || '',
                EMISOR_COMERCIAL: props.emisorNombreComercial || '',
                EMISOR_UBIGEO: props.emisorUbigeo || '',
                EMISOR_DIR: props.emisorDireccion || '',
                MIFACT_SANDBOX: props.mifactSandbox ?? 'true'
            },
            functionName: `${module}Lambda`,
            logRetention: props.logRetention
        });

        moduleLambda.addToRolePolicy(new PolicyStatement({
            effect: Effect.ALLOW,
            resources: [props.spacesTables.tableArn],
            actions: [
                'dynamodb:PutItem',
                'dynamodb:GetItem',
                'dynamodb:Scan',
                'dynamodb:UpdateItem'
            ]
        }));

        // Solo lectura: este Lambda consulta credenciales (incluido
        // token_mifact) pero nunca las escribe — el alta/edición de
        // remitentes pasa por el módulo público /remitente.
        moduleLambda.addToRolePolicy(new PolicyStatement({
            effect: Effect.ALLOW,
            resources: [props.remitentesTables.tableArn],
            actions: ['dynamodb:GetItem']
        }));

        // Ídem para las empresas emisoras (multi-tenant): el alta/edición
        // pasa por el módulo público /emisor.
        moduleLambda.addToRolePolicy(new PolicyStatement({
            effect: Effect.ALLOW,
            resources: [props.emisoresTables.tableArn],
            actions: ['dynamodb:GetItem']
        }));

        const eventRule = new EventRule(this, "EventConstruct");

        eventRule.rule.addTarget(
            new LambdaFunction(moduleLambda)            
        );

        this.moduleLambdaIntegration = new LambdaIntegration(moduleLambda)
        this.name = module;

    }
}
