exports.up = async function up(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.text('cleanup_targets').nullable();
    table.integer('parent_cleanup_id').nullable().references('id').inTable('platform_requests').onDelete('SET NULL').index();
  });
  await knex.schema.createTable('platform_request_cleanup_roots', table => {
    table.integer('request_id').notNullable().references('id').inTable('platform_requests').onDelete('CASCADE');
    table.string('resource_name').notNullable().index();
    table.primary(['request_id', 'resource_name']);
  });
};
exports.down = async function down(knex) {
  await knex.schema.dropTable('platform_request_cleanup_roots');
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('parent_cleanup_id');
    table.dropColumn('cleanup_targets');
  });
};
