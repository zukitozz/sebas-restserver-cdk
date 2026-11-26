export interface IRemitente{
    id?: string;
    direccion: string;
    tipo_documento: string;
    numero_documento: string;
    razon_social: string;
    nombre_comercial: string;
    token_mifact: string;
    ubigeo: string;
    correo: string;
    telefono?: string;
    /**
     * PROPIO (default, compatibilidad con filas viejas sin este campo): grifo
     * del mismo grupo que el transportista, con credenciales Mifact propias
     * — puede emitir su propia Guía de Remisión Remitente (token_mifact
     * obligatorio). EXTERNO: grifo fuera del grupo, sin credenciales SUNAT —
     * el despacho hacia ese destino solo genera GRE-Transportista y Factura
     * (ver services/despacho, api.mifact.ts no se le llama para GRE-R).
     */
    tipo?: 'PROPIO' | 'EXTERNO';
}