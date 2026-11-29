-- Secondary indexes chosen by measurement (report section 8.1).
--
-- Every candidate of the report was measured with EXPLAIN ANALYZE on 250,000
-- orders, before and after it was added (datagen/measure.py; results and
-- reasons in docs/performance.md). Only the indexes with a measured benefit are
-- created here:
--
-- * idx_paket_ilani_isletme_durum_baslangic: the listing search of the home
--   page reads the active listings of each approved business whose pickup
--   window has not started, instead of every listing.
-- * idx_siparis_isletme_zaman: the business report reads the orders of one
--   business in a date range instead of all its orders.
-- * idx_siparis_musteri_zaman: "my orders" reads the newest orders of one
--   customer in index order, without sorting all of them.
--
-- The candidate ODEME_ISLEMI(siparis_id, islem_turu, durum) is not created: the
-- foreign key index on siparis_id already finds the one to three payments of an
-- order, the measured times did not change, and inserting payments became
-- slower.
--
-- The indexes that MySQL created for the foreign keys on these leading columns
-- stay; see docs/performance.md.

CREATE INDEX idx_paket_ilani_isletme_durum_baslangic
    ON PAKET_ILANI (isletme_id, durum, teslim_baslangic);

CREATE INDEX idx_siparis_isletme_zaman
    ON SIPARIS (isletme_id, olusturulma_zamani);

CREATE INDEX idx_siparis_musteri_zaman
    ON SIPARIS (musteri_id, olusturulma_zamani);
