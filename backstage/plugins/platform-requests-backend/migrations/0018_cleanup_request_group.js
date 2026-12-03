exports.up = async function up(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.string('cleanup_request_group').nullable().index();
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('cleanup_request_group');
  });
};
