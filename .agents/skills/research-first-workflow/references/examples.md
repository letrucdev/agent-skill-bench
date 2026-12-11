# Worked examples

## Duplicate notifications from a RabbitMQ consumer (Spring Boot, Spring AMQP, MySQL outbox)

- **Problem**: a consumer sent a push and an email, then the final database write failed. The listener threw, the
  container rejected the message to the dead-letter queue, the outbox row stayed pending without its "sent" flags,
  and the outbox sweeper sent both channels again.
- **Sources**: rabbitmq.com/docs/reliability (consumers must be idempotent), rabbitmq.com/docs/dlx (dead-lettering
  is for messages that can never succeed), the Spring AMQP reference on exception handling (a listener exception
  rejects the message), Spring Modulith's `CompletionRegisteringAdvisor` (marks completion in a new transaction
  right after the side effect).
- **Choice**: save each channel's flag in its own short transaction right after that channel is sent; when the
  final write still fails, log and return normally so the message is acknowledged. The outbox row and its lease
  remain the source of truth, and the sweeper retries without repeating a sent channel.
- **Where**: the listener stays a thin adapter in the application layer; the two update queries live in the
  domain repository.

## A lost update under REPEATABLE READ (MySQL InnoDB, Hibernate)

- **Problem**: a service read some rows with a plain `SELECT`, then locked others with `SELECT … FOR UPDATE`, then
  read dependent rows with a plain `SELECT`. The plain reads used the snapshot taken at the first read, so a change
  committed while the service waited for the lock was invisible, and the later write overwrote it.
- **Sources**: the MySQL reference on consistent nonlocking reads and locking reads.
- **Choice**: read the dependent rows with a locking read after the lock (rows locked in a fixed order), or read
  the ids outside the transaction so the snapshot starts after the lock.
- **Test**: one thread takes the snapshot, a second commits a change, then the first continues; the assertion fails
  on the old code and passes on the new.

## Moving hard-coded texts into constants (a backend refactor)

- **Assessment**: a framework message bundle versus per-feature constants classes; constants chosen because the
  app has one language and the compiler checks every use.
- **Rules applied**: follow the existing naming of holders, keep output byte-identical (review the diff
  literal by literal and run the full suite), merge texts only along allowed module dependencies, keep a text that
  is a lookup key of stored rows in one constant used on both sides, record the rule in the project's conventions.
