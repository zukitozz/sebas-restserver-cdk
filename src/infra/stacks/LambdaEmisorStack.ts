import { Stack, StackProps } from 'aws-cdk-lib';
import { LambdaIntegration } from 'aws-cdk-lib/aws-apigateway';
import { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';
import { join } from 'path';

interface LambdaStackProps extends StackProps {
    emisoresTables: ITable;
    logRetention: number;
}

// Mismo patrón que LambdaRemitenteStack.ts — CRUD público de /emisor
// (empresas transportistas multi-tenant).
export class LambdaEmisorStack extends Stack {
    public readonly moduleLambdaIntegration: LambdaIntegration
    public readonly name: String

    constructor(scope: Construct, id: string, module: string, props: LambdaStackProps) {
        super(scope, id, props);

        const moduleLambda = new NodejsFunction(this, `${module}Lambda`, {
            runtime: Runtime.NODEJS_LATEST,
            handler: 'handler',
            entry: (join(__dirname, '../..', 'services', module, 'handler.ts')),
            environment: {
                TABLE_EMISORES: props.emisoresTables.tableName
            },
            logRetention: props.logRetention
        });

        moduleLambda.addToRolePolicy(new PolicyStatement({
            effect: Effect.ALLOW,
            resources: [props.emisoresTables.tableArn],
            actions: [
                'dynamodb:PutItem',
                'dynamodb:GetItem',
                'dynamodb:Scan',
                'dynamodb:UpdateItem',
                'dynamodb:Query'
            ]
        }));

        this.moduleLambdaIntegration = new LambdaIntegration(moduleLambda)
        this.name = module;
    }
}
