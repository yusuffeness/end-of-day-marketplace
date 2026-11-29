# EER diagram

The conceptual model of the platform in the Chen notation used by Elmasri and Navathe (Fundamentals of Database
Systems). Rendered images: [eer-diagram.png](eer-diagram.png), [eer-diagram.svg](eer-diagram.svg). Source:
[eer-diagram.dot](eer-diagram.dot), rendered with Graphviz:

```shell
dot -Kneato -Tpng -Gdpi=110 docs/erd/eer-diagram.dot -o docs/erd/eer-diagram.png
dot -Kneato -Tsvg docs/erd/eer-diagram.dot -o docs/erd/eer-diagram.svg
```

The compact crow's-foot version is [er-diagram.md](er-diagram.md); the tables derived from the model are in
[relational-schema.md](relational-schema.md), and the mapping steps in [eer-to-relational.md](eer-to-relational.md).

## Notation

| Symbol | Meaning |
| --- | --- |
| Rectangle | Entity type |
| Double rectangle | Weak entity type (DEGERLENDIRME) |
| Diamond | Relationship type |
| Double diamond | Identifying relationship of a weak entity type (reviewed in) |
| Ellipse | Attribute; an underlined name is the key attribute |
| Ellipse with ellipses attached | Composite attribute (ad_soyad, konum, teslim_penceresi) |
| Dashed ellipse | Derived attribute (SIPARIS.toplam_tutar = sum of adet x birim_fiyat over the items) |
| 1, N, M | Cardinality ratio of the participation |
| Double line | Total participation (every entity of that type takes part) |
| Circle with d | Disjoint specialization; the double line from the superclass marks it as total, and the defining attribute is written next to it |
| ⊂ | Subclass side of a specialization |

## Model

- **KULLANICI** holds one or more **ROL** (has role, M:N). The same account can be a customer, a business owner and
  an administrator.
- A KULLANICI **manages** businesses (1:N); every **ISLETME** has exactly one owner (total participation).
- An ISLETME **publishes** **PAKET_ILANI** listings (1:N, total on the listing side).
- A KULLANICI **places** and an ISLETME **receives** **SIPARIS** orders (both 1:N, total on the order side).
- An order **contains** listings (M:N) with the relationship attributes adet and birim_fiyat; birim_fiyat is the sale
  price at the time of purchase. Every order contains at least one listing.
- An order is **paid by** one or more **ODEME_ISLEMI** transactions (1:N, total on the transaction side).
  ODEME_ISLEMI is specialized by its defining attribute islem_turu into **TAHSILAT** (charge) and **IADE** (refund):
  disjoint (a transaction is exactly one of them) and total (there is no other kind). A refund **refunds** exactly one
  charge (1:N, total on the refund side).
- An order is **picked up as** at most one **TESLIM_ALMA** (1:1, total on the pickup side); its key is the six-digit
  teslim_kodu. A KULLANICI (the business owner) **verifies** pickups (1:N, partial: a pickup is verified only when the
  customer arrives).
- An order is **reviewed in** at most one **DEGERLENDIRME**. A review has no key of its own and cannot exist without
  its order, so it is a weak entity type identified by its owner SIPARIS through the 1:1 identifying relationship.
