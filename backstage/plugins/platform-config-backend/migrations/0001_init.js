/**
 * The coordinate tree (one row per node, a single `root` row for global
 * config) and the flat naming tokens. Former config-api Mongo collections
 * `enterprise_configuration` and `naming_conventions`.
 *
 * JSON lives in `text`, as in platform-requests, so the tests run on SQLite.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('config_nodes', table => {
    table.increments('id');
    table
      .integer('parent_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('config_nodes')
      .onDelete('CASCADE');
    table.string('level').notNullable();
    table.string('name').notNullable();
    table.text('config').notNullable();
    table.unique(['parent_id', 'name']);
  });
  await knex.schema.createTable('config_naming', table => {
    table.string('level').notNullable();
    table.string('name').notNullable();
    table.text('tokens').notNullable();
    table.primary(['level', 'name']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('config_naming');
  await knex.schema.dropTableIfExists('config_nodes');
};
