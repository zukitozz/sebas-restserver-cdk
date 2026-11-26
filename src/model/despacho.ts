import { IConductor, IDespacho, IDestinatario, IOrigen, IProductoPedido, IRemitente, IVehiculo, EstadoDespacho } from "../interfaces";
import { createRandomId } from "../services/shared/Utils";

function nowLima(): string {
    return new Date().toLocaleString('sv-SE', { timeZone: 'America/Lima' });
}

// A diferencia de Billing/Carrier/Route, Despacho no tiene numeración
// correlativa que calcular en el servidor: es un registro de coordinación
// entre roles (propietario / transportista / emisor / chofer) sobre un
// mismo traslado, antes y durante de que se emitan los comprobantes SUNAT
// reales en /billing. Por eso el constructor acepta el objeto parcial tal
// cual lo arma el cliente, en vez de una lista fija de parámetros.
//
// Los campos sin `?` en IDespacho (grifo_destino, planta_origen,
// empresa_mayorista, fecha_entrega, productos) se asumen validados por el
// caller antes de instanciar (ver saveDespacho en services/despacho/save.ts,
// que lanza MissingFieldException si faltan) — de ahí las aserciones `!`.
export class Despacho implements IDespacho {
    id: string;
    tenant_id?: string;
    estado: EstadoDespacho;
    grifo_destino: IDestinatario;
    planta_origen: IOrigen;
    empresa_mayorista: string;
    fecha_entrega: string;
    productos: IProductoPedido[];
    transportista?: IRemitente;
    conductor?: IConductor;
    vehiculo?: IVehiculo;
    es_transportista_externo?: boolean;
    id_gre_remitente?: string;
    numeracion_gre_remitente?: string;
    id_gre_transportista?: string;
    numeracion_gre_transportista?: string;
    id_factura?: string;
    numeracion_factura?: string;
    precio_flete?: number;
    comentario_rechazo?: string;
    creado_por?: string;
    fecha_creacion: string;
    fecha_actualizacion: string;

    constructor(data: Partial<IDespacho>) {
        this.id = data.id || createRandomId();
        this.tenant_id = data.tenant_id;
        this.estado = data.estado || 'BORRADOR';
        this.grifo_destino = data.grifo_destino!;
        this.planta_origen = data.planta_origen!;
        this.empresa_mayorista = data.empresa_mayorista!;
        this.fecha_entrega = data.fecha_entrega!;
        this.productos = data.productos || [];
        this.transportista = data.transportista;
        this.conductor = data.conductor;
        this.vehiculo = data.vehiculo;
        this.es_transportista_externo = data.es_transportista_externo ?? false;
        this.id_gre_remitente = data.id_gre_remitente;
        this.numeracion_gre_remitente = data.numeracion_gre_remitente;
        this.id_gre_transportista = data.id_gre_transportista;
        this.numeracion_gre_transportista = data.numeracion_gre_transportista;
        this.id_factura = data.id_factura;
        this.numeracion_factura = data.numeracion_factura;
        this.precio_flete = data.precio_flete;
        this.comentario_rechazo = data.comentario_rechazo;
        this.creado_por = data.creado_por;
        this.fecha_creacion = data.fecha_creacion || nowLima();
        this.fecha_actualizacion = nowLima();
    }
}
