package tr.edu.etu.endofday.schema;

import static org.assertj.core.api.Assertions.assertThat;
import static tr.edu.etu.endofday.schema.SchemaTestData.MISSING_ID;
import static tr.edu.etu.endofday.schema.SqlErrorAssertions.ER_COLUMNACCESS_DENIED_ERROR;
import static tr.edu.etu.endofday.schema.SqlErrorAssertions.ER_PROCACCESS_DENIED_ERROR;
import static tr.edu.etu.endofday.schema.SqlErrorAssertions.ER_TABLEACCESS_DENIED_ERROR;
import static tr.edu.etu.endofday.schema.SqlErrorAssertions.assertFailsWithErrorCode;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import tr.edu.etu.endofday.support.IntegrationTest;
import tr.edu.etu.endofday.support.ReportJdbc;

/**
 * Proves the role-based privileges of the database (init script and V8__grant_privileges_to_roles.sql): the
 * application account eod_app acts only through the role eod_role_app and the reporting account eod_report only
 * through eod_role_report. Neither account holds a privilege of its own on the schema, the application role may change
 * only the columns the application changes, and the reporting role may read only the report views.
 *
 * <p>Only the tests that change data run in a transaction. The refused statements run outside one, because MySQL
 * checks privileges before it touches any row and commits implicitly around DDL statements.
 */
class PrivilegesIntegrationTest extends IntegrationTest {

    @Autowired
    private JdbcClient jdbcClient;

    // Roles

    @Test
    void appAccountActsThroughTheApplicationRole() {
        assertThat(jdbcClient.sql("SELECT CURRENT_ROLE()").query(String.class).single())
                .isEqualTo("`eod_role_app`@`%`");
    }

    @Test
    void reportAccountActsThroughTheReportRole() {
        assertThat(ReportJdbc.client()
                        .sql("SELECT CURRENT_ROLE()")
                        .query(String.class)
                        .single())
                .isEqualTo("`eod_role_report`@`%`");
    }

    @Test
    void appAccountHoldsNoDirectPrivilegeOnTheSchema() {
        // SHOW GRANTS FOR a named account lists only what was granted to that account itself, not to its roles.
        List<String> grants = jdbcClient
                .sql("SHOW GRANTS FOR 'eod_app'@'%'")
                .query(String.class)
                .list();

        assertThat(grants)
                .contains("GRANT `eod_role_app`@`%` TO `eod_app`@`%`")
                .noneMatch(grant -> grant.contains("end_of_day"));
    }

    @Test
    void reportAccountHoldsNoDirectPrivilegeOnTheSchema() {
        List<String> grants = ReportJdbc.client()
                .sql("SHOW GRANTS FOR 'eod_report'@'%'")
                .query(String.class)
                .list();

        assertThat(grants)
                .contains("GRANT `eod_role_report`@`%` TO `eod_report`@`%`")
                .noneMatch(grant -> grant.contains("end_of_day"));
    }

    // eod_app

    @Test
    @Transactional
    void appAccountCanUpdateTheColumnsTheApplicationChanges() {
        long userId = new SchemaTestData(jdbcClient).createUser();

        int updated = jdbcClient
                .sql("UPDATE KULLANICI SET telefon = :telefon, aktif_mi = FALSE WHERE kullanici_id = :id")
                .params(Map.of("telefon", "05550000000", "id", userId))
                .update();

        assertThat(updated).isEqualTo(1);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "UPDATE KULLANICI SET eposta = 'baska@ornek.com' WHERE kullanici_id = :id",
                "UPDATE ISLETME SET yetkili_id = 1 WHERE isletme_id = :id",
                "UPDATE PAKET_ILANI SET isletme_id = 1 WHERE ilan_id = :id",
                "UPDATE SIPARIS SET isletme_id = 1 WHERE siparis_id = :id",
                "UPDATE TESLIM_ALMA SET teslim_kodu = '000000' WHERE siparis_id = :id"
            })
    void appAccountCannotUpdateOtherColumns(String statement) {
        assertFailsWithErrorCode(
                ER_COLUMNACCESS_DENIED_ERROR,
                () -> jdbcClient.sql(statement).param("id", MISSING_ID).update());
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "UPDATE ODEME_ISLEMI SET tutar = 1 WHERE islem_id = :id",
                "UPDATE SIPARIS_KALEMI SET adet = 1 WHERE siparis_id = :id",
                "UPDATE DEGERLENDIRME SET puan = 1 WHERE siparis_id = :id",
                "UPDATE ROL SET rol_adi = 'YONETICI' WHERE rol_id = :id"
            })
    void appAccountCannotChangeRecordedRows(String statement) {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient.sql(statement).param("id", MISSING_ID).update());
    }

    @Test
    void appAccountCannotCreateRoles() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient
                        .sql("INSERT INTO ROL (rol_adi) VALUES ('DENETCI')")
                        .update());
    }

    @Test
    void appAccountCannotCallTheProcedure() {
        assertFailsWithErrorCode(
                ER_PROCACCESS_DENIED_ERROR,
                () -> jdbcClient.sql("CALL proc_mark_not_picked_up()").update());
    }

    @Test
    void appAccountCannotReadReportViews() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient
                        .sql("SELECT COUNT(*) FROM v_order_summary")
                        .query(Long.class)
                        .single());
    }

    @Test
    @Transactional
    void appAccountCanDeleteRoleAssignments() {
        SchemaTestData data = new SchemaTestData(jdbcClient);
        long userId = data.createUser();
        long roleId = data.roleId("MUSTERI");
        data.insertUserRole(data.userRoleRow(userId, roleId));

        int deleted = jdbcClient
                .sql("DELETE FROM KULLANICI_ROL WHERE kullanici_id = :kullanici AND rol_id = :rol")
                .params(Map.of("kullanici", userId, "rol", roleId))
                .update();

        assertThat(deleted).isEqualTo(1);
    }

    @Test
    void appAccountCannotDeleteOrders() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient
                        .sql("DELETE FROM SIPARIS WHERE siparis_id = :id")
                        .param("id", MISSING_ID)
                        .update());
    }

    @Test
    void appAccountCannotDropTables() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient.sql("DROP TABLE SIPARIS").update());
    }

    @Test
    void appAccountCannotAlterTables() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient
                        .sql("ALTER TABLE SIPARIS ADD COLUMN yetki_denemesi INT")
                        .update());
    }

    @Test
    void appAccountCannotGrantPrivileges() {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> jdbcClient
                        .sql("GRANT SELECT ON end_of_day.SIPARIS TO 'eod_report'@'%'")
                        .update());
    }

    // eod_report

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "SELECT COUNT(*) FROM v_order_summary",
                "SELECT COUNT(*) FROM v_business_sales",
                "SELECT COUNT(*) FROM v_payment_summary",
                "SELECT COUNT(*) FROM v_review_summary",
                "SELECT COUNT(*) FROM v_business_status",
                "SELECT COUNT(*) FROM v_user_registrations"
            })
    void reportAccountCanReadEveryReportView(String query) {
        Long rows = ReportJdbc.client().sql(query).query(Long.class).single();

        assertThat(rows).isNotNull().isNotNegative();
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"SELECT COUNT(*) FROM KULLANICI", "SELECT COUNT(*) FROM SIPARIS"})
    void reportAccountCannotReadBaseTables(String query) {
        assertFailsWithErrorCode(
                ER_TABLEACCESS_DENIED_ERROR,
                () -> ReportJdbc.client().sql(query).query(Long.class).single());
    }
}
