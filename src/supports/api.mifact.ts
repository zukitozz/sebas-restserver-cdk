import axios from 'axios';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { posApi } from '../api';
import { TipoComprobante } from "./app.constant";
import { IBilling, ICarrier, ICarrierItem, IItem } from '../interfaces';
import { getRemitenteCredenciales } from '../services/remitente/credentials';
import { getEmisorCredenciales } from '../services/emisor/credentials';

// ─── Ambiente de pruebas de Mifact/SUNAT ────────────────────────────────
// Mientras el Lambda tenga MIFACT_SANDBOX=true (default si la variable no
// está seteada), TODO envío a Mifact —Factura, GRE-Transportista y
// GRE-Remitente— consigna el RUC y TOKEN fijos que exige el ambiente demo,
// sin importar el emisor real del documento (ni el remitente real que se
// haya buscado en RemitentesTable). El resto de los datos del emisor
// (razón social, nombre comercial, ubigeo, dirección) NO se tocan: solo
// NUM_NIF_EMIS y TOKEN.
//
// Para pasar a producción: en Launcher.ts poner mifactSandbox: 'false' y
// completar emisorToken con el token real (ver TODO ahí). Con eso, cada
// función vuelve a usar sus credenciales reales de siempre (EMISOR_RUC /
// EMISOR_TOKEN para Factura y GRE-Transportista, o
// remitente.numero_documento / remitente.token_mifact para GRE-Remitente).
const MIFACT_SANDBOX = process.env.MIFACT_SANDBOX !== 'false';
const SANDBOX_RUC = '20100100100';
const SANDBOX_TOKEN = 'gN8zNRBV+/FVxTLwdaZx0w==';

interface CredencialesEmisor {
    ruc: string;
    token: string;
}

/** RUC/TOKEN del emisor a consignar en el XML: fijos de pruebas en sandbox, o los reales (pasados por el caller) en producción. */
function resolverCredencialesEmisor(reales: CredencialesEmisor): CredencialesEmisor {
    return MIFACT_SANDBOX ? { ruc: SANDBOX_RUC, token: SANDBOX_TOKEN } : reales;
}

interface DatosEmisor {
    ruc: string;
    token: string;
    razonSocial: string;
    nombreComercial: string;
    ubigeo: string;
    direccion: string;
}

// ─── Multi-empresa ───────────────────────────────────────────────────────
// Factura de Flete y Guía Transportista se emiten bajo el RUC del
// transportista dueño del despacho (comprobante.ruc = despacho.transportista.
// numero_documento). Antes ese RUC/token/razón social/etc. salían fijos de
// env vars (EMISOR_RUC, EMISOR_TOKEN, ...) — una sola empresa hardcodeada.
// Ahora se busca primero en EmisoresTable por ese RUC (mismo patrón que
// GRE-Remitente ya usaba con RemitentesTable); si el RUC todavía no tiene
// fila ahí (empresa no migrada, o comprobante viejo sin ruc), se cae a las
// env vars legacy para no romper nada.
async function resolverDatosEmisor(ruc: string, ddbClient: DynamoDBClient): Promise<DatosEmisor> {
    const emisor = await getEmisorCredenciales(ruc, ddbClient);
    if (emisor) {
        console.log(`[resolverDatosEmisor] EmisoresTable: ruc="${emisor.numero_documento}" razon_social="${emisor.razon_social}" activo=${emisor.activo}`);
        return {
            ruc: emisor.numero_documento,
            token: emisor.token_mifact,
            razonSocial: emisor.razon_social,
            nombreComercial: emisor.nombre_comercial,
            ubigeo: emisor.ubigeo,
            direccion: emisor.direccion,
        };
    }
    console.log(`[resolverDatosEmisor] RUC="${ruc}" sin fila en EmisoresTable — usando fallback de env vars (EMISOR_RUC="${process.env.EMISOR_RUC}")`);
    return {
        ruc: process.env.EMISOR_RUC || '',
        token: process.env.EMISOR_TOKEN || '',
        razonSocial: process.env.EMISOR_RS || '',
        nombreComercial: process.env.EMISOR_COMERCIAL || '',
        ubigeo: process.env.EMISOR_UBIGEO || '',
        direccion: process.env.EMISOR_DIR || '',
    };
}

export interface PropsMiFact {
    hasErrorMiFact: boolean;
    messageMiFact: string;
    bodyRequest: any;
    response: any
}
export interface PropsConsultaRucMiFact {
    hasErrorMiFact: boolean;
    messageMiFact: string;
    razon_social: string | null;
    direccion: string | null;
}
export const createOrderApiMiFact = async(comprobante: any, ddbClient: DynamoDBClient): Promise<PropsMiFact> => {
    console.log(`[createOrderApiMiFact] tipo_comprobante=${comprobante.tipo_comprobante} id=${comprobante.id} numeracion=${comprobante.numeracion} ruc=${comprobante.ruc}`);
    switch (comprobante.tipo_comprobante) {
        case TipoComprobante.Factura:
        case TipoComprobante.Boleta:
        case TipoComprobante.NotaCredito:
            return createBilling(comprobante as IBilling, ddbClient);
        case TipoComprobante.GuiaTransportista:
            return createGuia(comprobante as ICarrier, ddbClient);
        case TipoComprobante.GuiaRemitente:
            return createGuiaRemitente(comprobante as ICarrier, ddbClient);
        default:
            return {
                hasErrorMiFact: true,
                messageMiFact: 'Tipo de comprobante no soportado',
                bodyRequest: null,
                response: null
            }
    }
}
export const createBilling = async(comprobante : IBilling, ddbClient: DynamoDBClient): Promise<PropsMiFact> => {
    try {
        const { receptor, detalle } = comprobante;
        let splitedAfectado = [];
        if (comprobante.numeracion_documento_afectado !== undefined) {
            splitedAfectado =  comprobante.numeracion_documento_afectado.split("-");
        }

        var arr_items: any = [] 

        detalle.forEach((item:IItem) => {
            arr_items.push(
                {
                    "COD_ITEM": item.codigo,
                    "COD_UNID_ITEM": item.medida?item.medida:"GLL",
                    "CANT_UNID_ITEM": item.cantidad,
                    "VAL_UNIT_ITEM": item.valor_unitario,
                    "PRC_VTA_UNIT_ITEM": item.precio_unitario,
                    "VAL_VTA_ITEM": item.valor,
                    "MNT_BRUTO": item.valor,
                    "MNT_PV_ITEM": item.precio_unitario,
                    "COD_TIP_PRC_VTA": "01",
                    "COD_TIP_AFECT_IGV_ITEM":"10",
                    "COD_TRIB_IGV_ITEM": "1000",
                    "POR_IGV_ITEM": "18",
                    "MNT_IGV_ITEM": item.igv,
                    "TXT_DESC_ITEM": item.descripcion,
                    "DET_VAL_ADIC01": "",
                    "DET_VAL_ADIC02": "",
                    "DET_VAL_ADIC03": "",
                    "DET_VAL_ADIC04": ""                
                }
            )
        });

        const datosEmisor = await resolverDatosEmisor(comprobante.ruc, ddbClient);
        const credencialesEmisor = resolverCredencialesEmisor({
            ruc: datosEmisor.ruc,
            token: datosEmisor.token,
        });

        const body = {
            "TOKEN": credencialesEmisor.token,
            "COD_TIP_NIF_EMIS": "6",
            "NUM_NIF_EMIS": credencialesEmisor.ruc,
            "NOM_RZN_SOC_EMIS": datosEmisor.razonSocial,
            "NOM_COMER_EMIS": datosEmisor.nombreComercial,
            "COD_UBI_EMIS": datosEmisor.ubigeo,
            "TXT_DMCL_FISC_EMIS": datosEmisor.direccion,
            "COD_TIP_NIF_RECP": receptor.tipo_documento,
            "NUM_NIF_RECP": receptor.numero_documento,
            "NOM_RZN_SOC_RECP": receptor.razon_social,
            "TXT_DMCL_FISC_RECEP": receptor.direccion,
            "FEC_EMIS": comprobante.fecha_emision,
            "FEC_VENCIMIENTO": comprobante.fecha_emision,
            "COD_TIP_CPE": comprobante.tipo_comprobante,
            "NUM_SERIE_CPE": comprobante.serie,
            "NUM_CORRE_CPE": comprobante.correlativo,
            "COD_MND": "PEN",
            "MailEnvio": receptor.correo,
            "COD_PRCD_CARGA": "001",
            "MNT_TOT_GRAVADO": comprobante.total_gravadas, 
            "MNT_TOT_TRIB_IGV": comprobante.total_igv, 
            "MNT_TOT": comprobante.total_venta, 
            "COD_PTO_VENTA": "jmifact",
            "ENVIAR_A_SUNAT": "false",
            "RETORNA_XML_ENVIO": "false",
            "RETORNA_XML_CDR": "false",
            "RETORNA_PDF": "false",
            "COD_FORM_IMPR":"001",
            "TXT_VERS_UBL":"2.1",
            "TXT_VERS_ESTRUCT_UBL":"2.0",
            "COD_ANEXO_EMIS":"0000",
            "COD_TIP_OPE_SUNAT": "0101",
            "COD_TIP_NC": (comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?"01":"",
            "TXT_DESC_MTVO": (comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?"anulacion de comprobante":"",
            "items": arr_items,
            "docs_referenciado": [
                {
                      "COD_TIP_DOC_REF": (comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?comprobante.tipo_documento_afectado:"",
                      "NUM_SERIE_CPE_REF": (comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?splitedAfectado[0]:"",
                      "NUM_CORRE_CPE_REF":(comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?splitedAfectado[1]:"",
                      "FEC_DOC_REF":(comprobante.tipo_comprobante == TipoComprobante.NotaCredito)?comprobante.fecha_documento_afectado:"",
                }
          ]
        }
        const response = await posApi.post(`${process.env.MIFACT_API}`, body);
        const bodyRequest = JSON.stringify(body);
        if(response.data){
            return {
                hasErrorMiFact: false,
                messageMiFact: 'Comprobante registrado correctamente ',
                bodyRequest,
                response: response.data
            }
        }else{
            return {
                hasErrorMiFact: false,
                messageMiFact: response.data.errors || 'Comprobante con error ',
                bodyRequest,
                response
            }
        }

    } catch (error: any) {
        console.error("createOrderApiMiFact error: ", error);
        if ( axios.isAxiosError(error) ) {
            return {
                hasErrorMiFact: true,
                messageMiFact: "createOrderApiMiFact: " + error.response?.data.message,
                bodyRequest: error,
                response: null
            }
        }
        return {
            hasErrorMiFact: true,
            messageMiFact : 'Error no controlado, hable con el administrador ' + error,
            bodyRequest: error,
            response: null
        }        
    }  
}
export const createGuia = async(comprobante: ICarrier, ddbClient: DynamoDBClient): Promise<PropsMiFact> => {
    try {
        const { remitente, destinatario, conductor, vehiculo, detalle } = comprobante;
        var arr_items: any = [] 
        let iter:number = 0;
        detalle.forEach((item:ICarrierItem) => {
            iter++;
            arr_items.push(
                {
                    "NUM_LINEA": item.numero,
                    "COD_ITEM": item.codigo,
                    "COD_UND_MEDIDA_ITEM": item.medida,
                    "DESC_ITEM": item.descripcion,
                    "CANT_ITEM": item.cantidad,
                    "PESO_ITEM": item.peso,
                    "COD_PRODUCTO_SUNAT": "",
                    "INDICADOR_BIEN_NORMALIZADO_ITEM": item.normalizado,
                    "COD_PARTIDA_ARANCELARIA": item.codigo_partida            
                }
            )
        });

        const datosEmisor = await resolverDatosEmisor(comprobante.ruc, ddbClient);
        const credencialesEmisor = resolverCredencialesEmisor({
            ruc: datosEmisor.ruc,
            token: datosEmisor.token,
        });

        const body = {
            "TOKEN": credencialesEmisor.token,
            "RETORNA_XML_ENVIO": "false",
            "RETORNA_XML_CDR": "false",
            "RETORNA_PDF": "true",
            "OBSERVACIONES": "ninguna",
            "COD_TIP_NIF_EMIS": "6",
            "NUM_NIF_EMIS": credencialesEmisor.ruc,
            "NOM_COMER_EMIS": datosEmisor.nombreComercial,
            "TXT_DMCL_FISC_EMIS": datosEmisor.direccion,
            "NOM_RZN_SOC_EMIS": datosEmisor.razonSocial,
            "COD_UBI_EMIS": datosEmisor.ubigeo,
            "COD_TIP_GUR": comprobante.tipo_comprobante,
            "NUM_SERIE_GUR": comprobante.serie,
            "ENVIAR_A_SUNAT": "true",
            "NUM_CORRE_GUR": comprobante.correlativo,
            "FEC_EMIS_GUR": comprobante.fecha_emision,
            "FEC_TRASLADO": comprobante.fecha_traslado,
            "COD_TIP_NIF_REMIT": remitente.tipo_documento,
            "NOM_RZN_SOC_REMITENTE": remitente.razon_social,
            "NUM_NIF_REMITENTE": remitente.numero_documento,
            "COD_TIP_NIF_DEST": destinatario.tipo_documento,
            "NOM_RZN_SOC_DEST": destinatario.razon_social,            
            "NUM_NIF_DEST": destinatario.numero_documento,
            "DIR_LLEGADA": comprobante.llegada_direccion,
            "UBI_LLEGADA": comprobante.llegada_ubigeo,
            "IND_TRANSBORDO": false,
            "PESO_BRUTO": comprobante.peso_bruto,
            "UND_MEDIDA": "KGM",
            "NUM_NIF_CONDUCT": conductor.numero_documento,
            "COD_TIP_NIF_CONDUCT": conductor.tipo_documento,
            "NOM_RZN_SOC_CONDUCT": conductor.nombres,
            "NRO_LICENCIA_CONDUCT": conductor.licencia,
            "PLACA": vehiculo.placa,
            "CONSTANCIA_VEHICULAR_TUC": vehiculo.tuc,
            "DIR_PARTIDA": comprobante.partida_direccion,
            "UBI_PARTIDA": comprobante.partida_ubigeo,
            "TXT_VERS_UBL":"2.1",
            "TXT_VERS_ESTRUCT_UBL":"2.0",
            "COD_PRCD_CARGA":"001",
            "NRO_REGISTRO_MTC": conductor.nro_registro_mtc,
            "items": arr_items
        }
        console.log(`[createGuia] POST ${process.env.MIFACT_API_GUIA} — enviando comprobante id=${comprobante.id} numeracion=${comprobante.numeracion}`);
        const response = await posApi.post(`${process.env.MIFACT_API_GUIA}`, body);
        console.log(`[createGuia] Respuesta Mifact status=${response.status} data=${JSON.stringify(response.data)}`);
        const bodyRequest = JSON.stringify(body);
        if(response.data){
            return {
                hasErrorMiFact: false,
                messageMiFact: 'Comprobante registrado correctamente ',
                bodyRequest,
                response: response.data
            }
        }else{
            return {
                hasErrorMiFact: false,
                messageMiFact: response.data.errors || 'Comprobante con error ',
                bodyRequest,
                response
            }
        }
    } catch (error: any) {
        console.error("[createGuia] error: ", error);
        if ( axios.isAxiosError(error) ) {
            console.error(`[createGuia] Axios error — status=${error.response?.status} data=${JSON.stringify(error.response?.data)}`);
            return {
                hasErrorMiFact: true,
                messageMiFact: "createGuiaApiMifact: " + error.response?.data.message,
                bodyRequest: error,
                response: null
            }
        }
        return {
            hasErrorMiFact: true,
            messageMiFact : 'Error no controlado, hable con el administrador ' + error,
            bodyRequest: error,
            response: null
        }
    }
}
export const createGuiaRemitente = async(comprobante: ICarrier, ddbClient: DynamoDBClient): Promise<PropsMiFact> => {
    try {
        const { destinatario, conductor, vehiculo, detalle } = comprobante;

        // Las credenciales SUNAT/Mifact del emisor real (el comprador/grifo
        // destino) se buscan siempre en la tabla RemitentesTable por RUC —
        // nunca se confía en el objeto `remitente` que venga en el body,
        // ya que ese campo puede haber sido manipulado por el cliente móvil.
        console.log(`[createGuiaRemitente] Buscando credenciales en RemitentesTable para ruc="${comprobante.ruc}" (comprobante id=${comprobante.id})`);
        const remitente = await getRemitenteCredenciales(comprobante.ruc, ddbClient);
        if (!remitente) {
            console.error(`[createGuiaRemitente] SIN CREDENCIALES: no existe ningún registro en RemitentesTable con numero_documento="${comprobante.ruc}"`);
            return {
                hasErrorMiFact: true,
                messageMiFact: `No se encontraron credenciales registradas para el RUC ${comprobante.ruc}`,
                bodyRequest: null,
                response: null
            }
        }
        console.log(`[createGuiaRemitente] Credenciales encontradas: numero_documento=${remitente.numero_documento} razon_social=${remitente.razon_social} token_mifact=${remitente.token_mifact ? `presente (${remitente.token_mifact.length} chars)` : 'VACÍO/AUSENTE'}`);

        var arr_items: any = []
        let iter:number = 0;
        detalle.forEach((item:ICarrierItem) => {
            iter++;
            arr_items.push(
                {
                    "NUM_LINEA": item.numero,
                    "COD_ITEM": item.codigo,
                    "DESC_ITEM": item.descripcion,
                    "CANT_ITEM": item.cantidad,
                    "PESO_ITEM": item.peso,
                    "COD_UND_MEDIDA_ITEM": item.medida,
                    "COD_PRODUCTO_SUNAT": "",
                    "INDICADOR_BIEN_NORMALIZADO_ITEM": item.normalizado,
                    "COD_PARTIDA_ARANCELARIA": item.codigo_partida            
                }
            )
        });

        // OJO: acá "reales" son las credenciales del remitente (comprador/
        // grifo destino) buscadas en RemitentesTable arriba — no las de
        // FuelHub. En sandbox se pisan igual que en las otras dos
        // funciones, porque el ambiente demo de Mifact exige el RUC/TOKEN
        // fijos sin importar a nombre de quién se emite el documento.
        const credencialesEmisor = resolverCredencialesEmisor({
            ruc: remitente.numero_documento,
            token: remitente.token_mifact,
        });
        console.log(`[createGuiaRemitente] Credenciales a usar en el XML: sandbox=${MIFACT_SANDBOX} NUM_NIF_EMIS=${credencialesEmisor.ruc}`);

        const body = {
            "TOKEN": credencialesEmisor.token,
            "RETORNA_XML_ENVIO": false,
            "RETORNA_XML_CDR": false,
            "RETORNA_PDF": true,
            "OBSERVACIONES": "ninguna",
            "COD_TIP_NIF_EMIS": "6",
            "NUM_NIF_EMIS": credencialesEmisor.ruc,
            "NOM_COMER_EMIS": remitente.nombre_comercial,
            "TXT_DMCL_FISC_EMIS": remitente.direccion,
            "NOM_RZN_SOC_EMIS": remitente.razon_social,
            "COD_UBI_EMIS": remitente.ubigeo,
            "COD_TIP_GUR": comprobante.tipo_comprobante,
            "NUM_SERIE_GUR": comprobante.serie,
            "ENVIAR_A_SUNAT": true,
            "NUM_CORRE_GUR": comprobante.correlativo,
            "FEC_EMIS_GUR": comprobante.fecha_emision,
            "COD_TIP_NIF_DEST": destinatario.tipo_documento,
            "NUM_NIF_DEST": destinatario.numero_documento,
            "DIR_LLEGADA": comprobante.llegada_direccion,
            "UBI_LLEGADA": comprobante.llegada_ubigeo,
            "NOM_RZN_SOC_DEST": destinatario.razon_social,     
            "MOT_TRASLADO":"01",
            "IND_TRANSBORDO": false,
            "PESO_BRUTO": comprobante.peso_bruto,//datos del transporte
            "UND_MEDIDA": "KGM",
            "MOD_TRASLADO":"02",
            "FEC_TRASLADO": comprobante.fecha_traslado,//datos necesario
            "NUM_NIF_CONDUCT": conductor.numero_documento,
            "COD_TIP_NIF_CONDUCT": conductor.tipo_documento,
            "NOM_RZN_SOC_CONDUCT": conductor.nombres,
            "NRO_LICENCIA_CONDUCT": conductor.licencia,
            "PLACA": vehiculo.placa,
            "DIR_PARTIDA": comprobante.partida_direccion,
            "UBI_PARTIDA": comprobante.partida_ubigeo,
            "TXT_CORREO_ENVIO": "soporte@mifact.net",//llenar este campo
            "INDICADOR_M1_L":"0",
            "TXT_VERS_UBL":"2.1",
            "TXT_VERS_ESTRUCT_UBL":"2.0",
            "COD_PRCD_CARGA":"001",
            "NRO_REGISTRO_MTC": conductor.nro_registro_mtc,
            "items": arr_items
        }
        console.log(`[createGuiaRemitente] POST ${process.env.MIFACT_API_GUIA} — enviando comprobante id=${comprobante.id} numeracion=${comprobante.numeracion}`);
        const response = await posApi.post(`${process.env.MIFACT_API_GUIA}`, body);
        console.log(`[createGuiaRemitente] Respuesta Mifact status=${response.status} data=${JSON.stringify(response.data)}`);
        const bodyRequest = JSON.stringify(body);
        if(response.data){
            return {
                hasErrorMiFact: false,
                messageMiFact: 'Comprobante registrado correctamente ',
                bodyRequest,
                response: response.data
            }
        }else{
            return {
                hasErrorMiFact: false,
                messageMiFact: response.data.errors || 'Comprobante con error ',
                bodyRequest,
                response
            }
        }
    } catch (error: any) {
        console.error("[createGuiaRemitente] error: ", error);
        if ( axios.isAxiosError(error) ) {
            console.error(`[createGuiaRemitente] Axios error — status=${error.response?.status} data=${JSON.stringify(error.response?.data)}`);
            return {
                hasErrorMiFact: true,
                messageMiFact: "createGuiaApiMifact: " + error.response?.data.message,
                bodyRequest: error,
                response: null
            }
        }
        return {
            hasErrorMiFact: true,
            messageMiFact : 'Error no controlado, hable con el administrador ' + error,
            bodyRequest: error,
            response: null
        }
    }
}