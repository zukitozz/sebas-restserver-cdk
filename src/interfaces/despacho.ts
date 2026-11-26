import { IConductor } from "./conductor";
import { IDestinatario } from "./destinatario";
import { IOrigen } from "./origen";
import { IRemitente } from "./remitente";
import { IVehiculo } from "./vehiculo";

export type EstadoDespacho =
    | 'BORRADOR'
    | 'PENDIENTE_TRANSPORTISTA'
    | 'LISTO_PARA_EMITIR'
    | 'EMITIENDO'
    | 'EMITIDO'
    | 'EN_TRANSITO'
    | 'ENTREGADO'
    | 'RECHAZADO'
    | 'ERROR';

export interface IProductoPedido {
    producto: 'DIESEL' | 'PREMIUM' | 'REGULAR';
    descripcion_sunat: string;
    volumen_galones: number;
    codigo_scop: string;
    proveedor: 'PETROPERU' | 'PRIMAX' | 'OTRO';
}

// App móvil FuelHub GO: orquesta el traslado de combustible entre los roles
// (propietario -> transportista externo -> emisor -> chofer) antes/durante
// de que se generen los comprobantes SUNAT reales en /billing.
export interface IDespacho {
    id?: string;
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
    /** Motivo que ingresa el emisor al rechazar el despacho (estado RECHAZADO) — el chofer lo ve para corregir y reenviar. */
    comentario_rechazo?: string;
    creado_por?: string;
    fecha_creacion?: string;
    fecha_actualizacion?: string;
}
