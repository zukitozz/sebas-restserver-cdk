import { App } from "aws-cdk-lib";
import { DataStack } from "./stacks/DataStack";
import { LambdaStack } from "./stacks/LambdaStack";
import { ApiStack } from "./stacks/ApiStack";
import { LambdaScheduleStack } from "./stacks/LambdaScheduleStack";
import { LambdaRouteStack } from "./stacks/LambdaRouteStack";
import { LambdaDespachoStack } from "./stacks/LambdaDespachoStack";
import { LambdaRemitenteStack } from "./stacks/LambdaRemitenteStack";
import { LambdaEmisorStack } from "./stacks/LambdaEmisorStack";

const app = new App();
const dataStack = new DataStack(app, "DataStack");
const lambdas = []
const lambdaStackBilling = new LambdaStack(app, "LambdaBillingStack", 'billing', {
    spacesTables: dataStack.spacesTable,
    seriesTables: dataStack.seriesTable,
    logRetention: 7
});
const lambdaStackUtil = new LambdaStack(app, "LambdaUtilStack", 'util', {
    spacesTables: dataStack.spacesTable,
    seriesTables: dataStack.seriesTable,
    logRetention: 7
});
const lambdaScheduleStack = new LambdaScheduleStack(app, "LambdaScheduleStack", 'schedule', {
    spacesTables: dataStack.spacesTable,
    remitentesTables: dataStack.remitentesTable,
    emisoresTables: dataStack.emisoresTable,
    apiMifact: 'https://demo.mifact.net.pe/api/invoiceService.svc/SendInvoice',
    apiMifactGuia: 'https://demo.mifact.net.pe/api/GuiaRemision.svc/SendGuia',
    // Multi-empresa: Factura y Guía Transportista ahora buscan las
    // credenciales del emisor en EmisoresTable por RUC (comprobante.ruc =
    // despacho.transportista.numero_documento), igual que GRE-Remitente ya
    // buscaba en RemitentesTable. Estos valores de acá abajo quedan solo
    // como FALLBACK si el RUC no tiene fila en EmisoresTable todavía (ej.
    // durante la migración) — no borrar hasta terminar de dar de alta a
    // todas las empresas vía POST /emisor.
    emisorRuc: '20100100100',
    emisorToken: '', // TODO(Jorge): token real de Mifact, solo si se sigue usando el fallback.
    emisorRazonSocial: 'Mi Empresa S.A.C.',
    emisorNombreComercial: 'Mi Empresa',
    emisorUbigeo: '150101',
    emisorDireccion: 'Av. Ejemplo 123',
    // Ambiente de pruebas: mientras esto sea 'true', TODO envío a Mifact
    // (Factura, GRE-Transportista y GRE-Remitente) usa el RUC 20100100100
    // y el TOKEN de pruebas fijos, sin importar las credenciales reales
    // encontradas en EmisoresTable/RemitentesTable (ver api.mifact.ts).
    // TODO(Jorge): poner 'false' cuando pases a producción.
    mifactSandbox: 'true',
    logRetention: 7
});
const lambdaRouteStack = new LambdaRouteStack(app, "LambdaRouteStack", 'route', {
    routesTables: dataStack.routesTable,
    logRetention: 7
});
const lambdaDespachoStack = new LambdaDespachoStack(app, "LambdaDespachoStack", 'despacho', {
    despachosTables: dataStack.despachosTable,
    logRetention: 7
});
const lambdaRemitenteStack = new LambdaRemitenteStack(app, "LambdaRemitenteStack", 'remitente', {
    remitentesTables: dataStack.remitentesTable,
    logRetention: 7
});
const lambdaEmisorStack = new LambdaEmisorStack(app, "LambdaEmisorStack", 'emisor', {
    emisoresTables: dataStack.emisoresTable,
    logRetention: 7
});
lambdas.push({ name: lambdaStackBilling.name, lambdaIntegration: lambdaStackBilling.moduleLambdaIntegration });
lambdas.push({ name: lambdaStackUtil.name, lambdaIntegration: lambdaStackUtil.moduleLambdaIntegration });
lambdas.push({ name: lambdaScheduleStack.name, lambdaScheduleIntegration: lambdaScheduleStack.moduleLambdaIntegration });
lambdas.push({ name: lambdaRouteStack.name, lambdaIntegration: lambdaRouteStack.moduleLambdaIntegration });
lambdas.push({ name: lambdaDespachoStack.name, lambdaIntegration: lambdaDespachoStack.moduleLambdaIntegration });
lambdas.push({ name: lambdaRemitenteStack.name, lambdaIntegration: lambdaRemitenteStack.moduleLambdaIntegration });
lambdas.push({ name: lambdaEmisorStack.name, lambdaIntegration: lambdaEmisorStack.moduleLambdaIntegration });
new ApiStack(app, "ApiStack", lambdas)