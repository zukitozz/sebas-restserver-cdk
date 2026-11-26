// Empresa transportista/emisora "dueña" de una instancia de la app — la que
// genera Guía de Remisión Transportista y Factura de Flete bajo su propio
// RUC. `numero_documento` (el RUC) ES el tenant_id: es la clave de la tabla
// EmisoresTable y también el valor que se guarda en el atributo Cognito
// `custom:tenant_id` de cada usuario de esa empresa — así no hace falta
// ningún atributo custom nuevo en el User Pool (Cognito no permite agregarlos
// a un pool ya creado).
export interface IEmisor{
    id?: string;
    tipo_documento: string;
    numero_documento: string;
    razon_social: string;
    nombre_comercial: string;
    ubigeo: string;
    direccion: string;
    token_mifact: string;
    correo?: string;
    /** false = empresa deshabilitada (no debería poder emitir). Default true. */
    activo?: boolean;
    fecha_creacion?: string;
    fecha_actualizacion?: string;
}