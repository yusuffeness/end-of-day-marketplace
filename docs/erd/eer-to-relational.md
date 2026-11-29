# From the EER model to the relational schema

The tables of `V1__create_schema.sql` follow from the [EER diagram](eer-diagram.md) with the mapping algorithm of
Elmasri and Navathe (steps 1 to 9). Each step lists the constructs it maps and the resulting relations; the full
column list is in [relational-schema.md](relational-schema.md).

| Step | Construct | Result |
| --- | --- | --- |
| 1. Regular entity types | KULLANICI, ROL, ISLETME, PAKET_ILANI, SIPARIS, ODEME_ISLEMI, TESLIM_ALMA | One relation each with its simple attributes. Composite attributes are flattened into their components: ad_soyad into ad and soyad, konum into sehir, ilce and adres, teslim_penceresi into teslim_baslangic and teslim_bitis. The key attributes become primary keys (kullanici_id, rol_id, isletme_id, ilan_id, siparis_id, islem_id); teslim_kodu is handled in step 3. |
| 2. Weak entity types | DEGERLENDIRME, owner SIPARIS | DEGERLENDIRME(siparis_id, puan, yorum, olusturulma_zamani). The key of the owner becomes a foreign key; because the identifying relationship is 1:1, it is the whole primary key (no partial key is needed). |
| 3. Binary 1:1 relationships | picked up as (SIPARIS 1 : 1 TESLIM_ALMA, total on TESLIM_ALMA) | Foreign key approach: TESLIM_ALMA receives siparis_id. Since every pickup belongs to exactly one order and is accessed through it, siparis_id is chosen as primary key, and the key attribute of the model, teslim_kodu, is kept as a UNIQUE alternate key. |
| 4. Binary 1:N relationships | manages, publishes, places, receives, paid by, verifies | The key of the 1-side becomes a foreign key in the N-side relation: ISLETME.yetkili_id, PAKET_ILANI.isletme_id, SIPARIS.musteri_id, SIPARIS.isletme_id, ODEME_ISLEMI.siparis_id, TESLIM_ALMA.dogrulayan_id (NULL until verified, because the participation is partial). Total participation becomes NOT NULL. |
| 5. Binary M:N relationships | has role, contains | Relationship relations: KULLANICI_ROL(kullanici_id, rol_id) and SIPARIS_KALEMI(siparis_id, ilan_id, adet, birim_fiyat). The primary key is the pair of foreign keys; the relationship attributes become columns. |
| 6. Multivalued attributes | none | The model has no multivalued attribute (the roles of a user are a relationship, step 5). |
| 7. N-ary relationships | none | All relationships are binary. |
| 8. Specialization | ODEME_ISLEMI into TAHSILAT and IADE, disjoint and total, defining attribute islem_turu | Option 8C, a single relation with a type attribute: the subclasses have no specific attributes of their own, so one relation ODEME_ISLEMI with islem_turu IN ('TAHSILAT', 'IADE') represents both without NULL-only columns. The recursive relationship refunds (TAHSILAT 1 : N IADE) becomes the self-referencing foreign key kaynak_islem_id, which must be NULL for a charge and NOT NULL for a refund (check constraint), and must point to a charge of the same order (trigger EOD-003). |
| 9. Union types (categories) | none | The model has no category. |

## Derived attribute

SIPARIS.toplam_tutar is derived from the items (sum of adet x birim_fiyat) and is not stored, so it can never
disagree with them. It is computed by the view v_order_summary and by the order queries of the application.

## Result

Ten relations: KULLANICI, ROL, KULLANICI_ROL, ISLETME, PAKET_ILANI, SIPARIS, SIPARIS_KALEMI, ODEME_ISLEMI,
TESLIM_ALMA, DEGERLENDIRME, as in report section 3. Their normal forms are shown in
[../normalization.md](../normalization.md).
