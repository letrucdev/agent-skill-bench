# Clean code inside the project's structure

Apply every rule here during step 5. The project's own conventions win where they are more specific. Use the
project's existing holders, layers and patterns first; the shapes in "By language" are for when one must be created.

## Sources for the principles

Read the definition at its source before applying a principle. Documents the user or the project supplied come
first; these sources come next.

- Clean Architecture: Robert C. Martin, "The Clean Architecture" (2012),
  https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html, and his book *Clean Architecture*
  (2017).
- SOLID: Robert C. Martin, "Solid Relevance" (2020), https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html.
- Clean Code: Robert C. Martin, *Clean Code: A Handbook of Agile Software Craftsmanship* (2008).
- DDD: Eric Evans, *Domain-Driven Design Reference* (2015, CC BY 4.0),
  https://domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf, and Martin Fowler's summary,
  https://martinfowler.com/bliki/DomainDrivenDesign.html.

When the project applies a principle in its own way (its layers, its aggregate rules), follow the project and ask the
user where the two differ.

## Structure

- **Clean Architecture and DDD**: find the project's layers (for example domain, application, infrastructure or web;
  data, application, presentation) and keep the dependency rule: the domain depends on nothing outward, use cases
  orchestrate, adapters (controllers, message listeners, repositories, UI) translate to and from the outside.
  - Business rules live in the domain or application service of their feature; another feature is reached through its
    public service, not its tables.
  - Name things in the domain's language (the glossary or spec when one exists). Respect any rule the project has
    about dependencies between feature packages or modules.
  - Size the layers to the project: a new or small project starts from the layout its framework's generator creates.
    A port, repository interface or factory appears only for a real boundary (database, external service, clock) or a
    second implementation.
- **SOLID**: one reason to change per class or function; interfaces at boundaries to outside systems; extension
  through the library's extension points rather than edits to shared code for one caller; an interface only with a
  real second implementation or boundary.

## Code

- Intention-revealing names; small functions split by job, not by line count.
- Every line is live: remove dead code, commented-out code, unused constants and generator leftovers.
- Parse and validate input once, at the boundary, into typed values: value objects, enums, and the date and money types
  of the chosen libraries. Pass those inward; inner layers receive typed values, not strings to parse again.
- Each rule is validated in one place, and the rules are checked in the order the business documents give.
- When a library has no direct API and a workaround is unavoidable, it lives in one well-named function with a
  one-line comment on why and a test.
- Errors are handled where they can be handled and logged or returned otherwise. A business error code is used only
  for the errors that mean it; framework errors such as 413, 415 or 429 keep their own meaning.
- Code that only tests need, such as a settable clock, lives in the test code.

## Comments

Names and small functions carry the meaning. A function whose name and signature tell its business purpose, such as
`calculateRefund(booking, now)` or `isPeakHour(hour)`, has no comment and no doc block.

- A comment is one short line, written only for what the code cannot show: the why. That means a business rule's
  source, a non-obvious constraint, a workaround and its reason, or a known limit.
- History lives in git; what the code does lives in the code.
- Doc comments on a public API appear only where the project's conventions or a published library require them, and
  state the contract.

## Named values (no magic numbers or magic strings)

A number or string with a business or technical meaning is a named constant or an enum member, defined once in the
module that owns it. This covers limits, durations, rates, percentages, decimal scales, sizes, ports, status values,
keys, formats and time zones.

- Validation schemas, calculations, database column sizes (where the migration tool allows) and messages refer to that
  one definition. A message that states a limit interpolates the constant.
- The units and constants the platform or library already defines replace conversion numbers: `Duration.ofHours(4)`,
  `ChronoUnit.MINUTES`, Luxon `Duration`, `CarbonInterface::MINUTES_PER_HOUR`, the framework's HTTP status constants,
  and `toFixed(MONEY_SCALE)` with `MONEY_SCALE` defined once.
- Inline literals are fine for `0`, `1` and `-1` as identity, index or step; in tests and seed data; and inside a
  constant's own definition, such as `Duration.ofMinutes(15)`.

## Enums

Closed sets (statuses, error codes, roles, types, units) are the language's enum: a backed enum in PHP, an enum in Java
or Kotlin, an enhanced enum in Dart, an `as const` object with its union type in TypeScript (or a TS `enum` where the
project already uses them).

- Behaviour that belongs to a member lives on the enum, for example an error code's HTTP status or a status's label,
  in one place instead of `switch` statements across the code.
- The enum is stored with the ORM's enum mapping, or a check constraint built from the same values.
- Code compares against enum members.

## User-facing texts

Every user-facing text, and every literal used in more than one place, comes from one constants file of its area, not
from a service, repository, controller, entity or UI widget.

- Use the holder the project already has (localisation files, `strings.ts`, `AppStrings`, `R.string`, `<Feature>Texts`,
  an error-code enum). If there is none, propose one per feature (or one per app for small apps), get it approved and
  record it in the project's conventions.
- Fixed texts are named constants; texts with values are typed functions that hide the template, and take numbers,
  money and dates already formatted by the project's formatters.
- Texts shared by several features go to a shared module; a text about one thing (such as "not found") belongs to the
  feature that owns that thing. Reuse a text only along existing dependencies between modules.
- A text that is also a lookup key of stored data is built from one constant on both sides.
- These stay where they are: log messages, comments and docs, test data (tests keep asserting the literal text), seed
  or demo data.
- Every user-facing text is in the language of the business documents, including the details inside a message and the
  framework's default validation messages; configure the framework's localisation for those.

## Reuse

- Logic used in two or more places becomes one function or component in the layer that owns it (a domain method, an
  application helper, a shared module, a design-system widget). Search the repository for an existing helper before
  writing one; extend it when it is close.
- Merge near-copies that must change together; keep two copies when they only look alike but mean different things
  (two features' status labels that happen to share a word).
- Reuse only along dependencies the project allows; a dependency between modules is not added just to share a string.
- For a cross-cutting concern prefer the framework's declarative tool (an annotation, middleware, decorator,
  interceptor) or a small custom one.

## By language

### Java / Kotlin (Spring and others)

- Domain constants are `static final` fields in the class that owns the rule: `Booking.MAX_DURATION =
  Duration.ofHours(4)`, `Money.SCALE = 2` with `RoundingMode.HALF_UP`. Bean Validation annotations take them
  (`@Size(max = Booking.TITLE_MAX)`); Spring's `HttpStatus`, `java.time` units and `ChronoUnit` replace raw numbers.
- Closed sets are enums carrying their data and behaviour: `enum ErrorCode { SLOT_TAKEN(HttpStatus.CONFLICT), … }`
  with `ErrorCode.status()`.
- Texts: one non-instantiable class per feature, such as `BookingTexts` (`public final class`, private constructor; no
  constant interfaces, per Effective Java). Constants are `UPPER_SNAKE_CASE` `static final String` (Google Java Style),
  usable in annotations such as `@NotBlank(message = BookingTexts.DATE_REQUIRED)`. Texts with values are typed static
  methods that keep `String.formatted` inside: `public static String cancelled(String bookingCode)`; write `%%` for a
  per cent sign.
- When a domain class needs a text and the domain must not depend on the application layer, that feature's holder sits
  in its domain package.
- `messages.properties` with a `MessageSource` is the framework's way when a second language is planned (Spring Boot
  reads bundles as UTF-8); for a single-language app constants are checked by the compiler. Mind `MessageFormat`'s
  quote and number-grouping rules if bundles are used.

### TypeScript / JavaScript (React, Vue, Node)

- Named values next to the rule:
  `export const BOOKING_LIMITS = { maxMinutes: Duration.fromObject({ hours: 4 }).as('minutes'), titleMax: 100 } as const`;
  schemas use them (`z.string().max(BOOKING_LIMITS.titleMax)`) and messages interpolate them
  (`` `at most ${BOOKING_LIMITS.titleMax} characters` ``).
- Closed sets: `export const BookingStatus = { Confirmed: 'confirmed', Cancelled: 'cancelled' } as const` plus
  `type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus]`, unless the project already uses TS `enum`.
  Use the framework's status constants (`HttpStatus.CONFLICT` in NestJS) for HTTP codes.
- Texts: one `as const` object per app or feature, such as `export const S = { save: 'Save', … } as const`, with
  functions for texts with values: `bookingCancelled: (code: string) => \`Booking ${code} was cancelled\``. With an i18n
  library installed (i18next, react-intl, vue-i18n), use its message files and keys.

### PHP / Laravel

- Class constants (`public const TITLE_MAX = 100;`) on the domain class.
- Backed enums for closed sets (`enum BookingStatus: string { case Confirmed = 'confirmed'; … }`) with methods for
  their behaviour, cast on the model (`protected $casts = ['status' => BookingStatus::class]`) and used in validation
  (`Rule::enum(BookingStatus::class)`).
- `Symfony\Component\HttpFoundation\Response::HTTP_CONFLICT` and Carbon's unit constants replace raw numbers.
- Texts in the framework's `lang/` files with `__()` when localisation is used, or a per-feature texts class; validator
  messages localised in `lang/<locale>/validation.php`.

### Dart / Flutter

- `abstract final class BookingLimits { static const maxDuration = Duration(hours: 4); }` and enhanced enums
  (`enum BookingStatus { confirmed('confirmed'); const BookingStatus(this.value); final String value; }`).
- Texts: one `abstract final class AppStrings` (or per feature) with `static const String` fields and static methods
  for texts with values, or the project's `intl` / ARB files when localisation is set up.
- Dates, times and numbers through the project's formatter (`intl` patterns), built outside widgets.

### Swift / Android

- iOS: `Localizable.strings` / String Catalogs with `String(localized:)`; Android: `res/values/strings.xml` with
  `getString(R.string.…)`. Views read texts from there.

### SQL migrations

- Column sizes and check constraints come from the same constants when the migration tool is code (Laravel, TypeORM,
  Prisma, Flyway Java migrations). In plain SQL migrations, name the constraint and mention the constant's name in a
  comment so a reviewer can match them.
