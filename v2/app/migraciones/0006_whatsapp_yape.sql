-- ============================================================
-- Cobrar fiados por WhatsApp
--
-- neg_clientes.telefono : celular del cliente (9 dígitos, Perú) o ''.
--                         Solo se usa para abrir su chat de WhatsApp.
-- negocios.yape_numero  : Yape del negocio (9 dígitos) o ''.
-- negocios.yape_nombre  : a nombre de quién está ese Yape.
-- Los dos últimos salen en el mensaje de cobro. Se guardan aquí y no
-- en el código, para que no queden en el repositorio público.
-- ============================================================

ALTER TABLE neg_clientes ADD COLUMN telefono TEXT NOT NULL DEFAULT '';
ALTER TABLE negocios ADD COLUMN yape_numero TEXT NOT NULL DEFAULT '';
ALTER TABLE negocios ADD COLUMN yape_nombre TEXT NOT NULL DEFAULT '';
