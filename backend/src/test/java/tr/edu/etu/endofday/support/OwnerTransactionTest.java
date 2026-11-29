package tr.edu.etu.endofday.support;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

/**
 * Base class for schema tests that prove rules of the database itself (constraints, triggers, the procedure and the
 * views) rather than what the application may do.
 *
 * <p>Since V8__grant_privileges_to_roles.sql the application account eod_app holds only the privileges the application
 * needs: it cannot insert roles, change foreign keys or amounts after the fact, call the procedure or read the views.
 * Tests that have to do exactly that run as the schema owner eod_owner instead. Each test runs in one eod_owner
 * transaction that is rolled back afterwards, so the tests leave no rows behind. Every statement sent through
 * {@link #jdbcClient} or {@link OwnerJdbc#client()} on the test thread joins that transaction.
 *
 * <p>What eod_app and eod_report may and may not do is proven separately, by PrivilegesIntegrationTest.
 */
public abstract class OwnerTransactionTest extends IntegrationTest {

    private static final PlatformTransactionManager OWNER_TRANSACTIONS =
            new JdbcTransactionManager(OwnerJdbc.dataSource());

    /** The eod_owner connection, bound to the transaction of the running test. */
    protected final JdbcClient jdbcClient = OwnerJdbc.client();

    private TransactionStatus ownerTransaction;

    @BeforeEach
    protected void beginOwnerTransaction() {
        ownerTransaction = OWNER_TRANSACTIONS.getTransaction(TransactionDefinition.withDefaults());
    }

    @AfterEach
    protected void rollBackOwnerTransaction() {
        OWNER_TRANSACTIONS.rollback(ownerTransaction);
    }
}
