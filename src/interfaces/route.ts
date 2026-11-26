import { IDestinatario, IOrigen } from ".";


export interface IRoute{
    id?: string;
    origen: IOrigen;
    destino: IDestinatario;
    precio: number;
    fecha_crea: string;
    fecha_modifica?: string;
    estado: number;
    /** RUC de la empresa transportista dueña de esta ruta (multi-tenant) — mismo valor que despacho.tenant_id. */
    tenant_id?: string;
}