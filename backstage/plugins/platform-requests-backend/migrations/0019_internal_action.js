exports.up = async function up(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.text('internal_action').nullable();
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('internal_action');
  });
};
