-- Role-based access control at the database level (report section 7.3).
--
-- Up to V7 the runtime accounts held their privileges directly: eod_app had
-- SELECT, INSERT, UPDATE and EXECUTE on the whole schema (database init
-- script) and DELETE on KULLANICI_ROL (V5); eod_report had SELECT on the
-- reporting views (V5, V6). This migration moves every runtime privilege to a
-- database role and narrows it to what each account actually uses:
--
--   eod_role_app     the application: SELECT on the tables, INSERT on the
--                    tables it creates rows in, UPDATE only on the columns it
--                    changes, DELETE only on KULLANICI_ROL; no EXECUTE, no
--                    DDL and no GRANT
--   eod_role_report  the reporting account: SELECT on the views, nothing else
--
-- The roles are created by the database init script and are the default roles
-- of eod_app and eod_report. The direct grants are revoked at the end, so each
-- account holds exactly the privileges of its role.
--
-- The privileges of eod_role_app were derived from the SQL of the application
-- (backend/src/main/java/**/repository). A statement that needs a privilege
-- not listed here fails with error 1142 (table) or 1143 (column); the
-- integration tests run the application with exactly these privileges.
-- Triggers, the procedure and the event run with the privileges of their
-- definer (eod_owner), so they are not limited by these grants.

-- eod_role_app: reading ---------------------------------------------------

GRANT SELECT ON KULLANICI TO 'eod_role_app';
GRANT SELECT ON ROL TO 'eod_role_app';
GRANT SELECT ON KULLANICI_ROL TO 'eod_role_app';
GRANT SELECT ON ISLETME TO 'eod_role_app';
GRANT SELECT ON PAKET_ILANI TO 'eod_role_app';
GRANT SELECT ON SIPARIS TO 'eod_role_app';
GRANT SELECT ON SIPARIS_KALEMI TO 'eod_role_app';
GRANT SELECT ON ODEME_ISLEMI TO 'eod_role_app';
GRANT SELECT ON TESLIM_ALMA TO 'eod_role_app';
GRANT SELECT ON DEGERLENDIRME TO 'eod_role_app';

-- eod_role_app: creating rows (ROL is reference data and is never written) --

GRANT INSERT ON KULLANICI TO 'eod_role_app';
GRANT INSERT ON KULLANICI_ROL TO 'eod_role_app';
GRANT INSERT ON ISLETME TO 'eod_role_app';
GRANT INSERT ON PAKET_ILANI TO 'eod_role_app';
GRANT INSERT ON SIPARIS TO 'eod_role_app';
GRANT INSERT ON SIPARIS_KALEMI TO 'eod_role_app';
GRANT INSERT ON ODEME_ISLEMI TO 'eod_role_app';
GRANT INSERT ON TESLIM_ALMA TO 'eod_role_app';
GRANT INSERT ON DEGERLENDIRME TO 'eod_role_app';

-- eod_role_app: changing rows, column by column -------------------------
-- SIPARIS_KALEMI, ODEME_ISLEMI and DEGERLENDIRME are never changed after they
-- are written: an order item, a payment transaction or a review is a record of
-- what happened, so the application cannot update them.

-- profile, password and the active flag (administrator)
GRANT UPDATE (ad, soyad, telefon, parola_ozeti, aktif_mi) ON KULLANICI TO 'eod_role_app';
-- business details, approval and the active flag (administrator)
GRANT UPDATE (isletme_adi, sehir, ilce, adres, telefon, onay_durumu, aktif_mi) ON ISLETME TO 'eod_role_app';
-- sale price, stock and deactivation of a listing
GRANT UPDATE (satis_fiyati, kalan_adet, durum) ON PAKET_ILANI TO 'eod_role_app';
-- status changes of an order and the cancellation time
GRANT UPDATE (durum, iptal_zamani) ON SIPARIS TO 'eod_role_app';
-- pickup verification
GRANT UPDATE (teslim_zamani, dogrulayan_id) ON TESLIM_ALMA TO 'eod_role_app';

-- eod_role_app: deleting rows (revoking a role; every other record is only
-- deactivated, report section 5.2) ----------------------------------------

GRANT DELETE ON KULLANICI_ROL TO 'eod_role_app';

-- eod_role_report: the reporting views only ---------------------------------

GRANT SELECT ON v_order_summary TO 'eod_role_report';
GRANT SELECT ON v_business_sales TO 'eod_role_report';
GRANT SELECT ON v_payment_summary TO 'eod_role_report';
GRANT SELECT ON v_review_summary TO 'eod_role_report';
GRANT SELECT ON v_business_status TO 'eod_role_report';
GRANT SELECT ON v_user_registrations TO 'eod_role_report';

-- Revoke the direct grants of the earlier versions -----------------------

REVOKE SELECT, INSERT, UPDATE, EXECUTE ON end_of_day.* FROM 'eod_app'@'%';
REVOKE DELETE ON KULLANICI_ROL FROM 'eod_app'@'%';

REVOKE SELECT ON v_order_summary FROM 'eod_report'@'%';
REVOKE SELECT ON v_business_sales FROM 'eod_report'@'%';
REVOKE SELECT ON v_payment_summary FROM 'eod_report'@'%';
REVOKE SELECT ON v_review_summary FROM 'eod_report'@'%';
REVOKE SELECT ON v_business_status FROM 'eod_report'@'%';
REVOKE SELECT ON v_user_registrations FROM 'eod_report'@'%';
