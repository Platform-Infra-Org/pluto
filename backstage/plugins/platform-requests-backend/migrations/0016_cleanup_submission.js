exports.up = async function up(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.string('cleanup_requested_at').nullable();
    table.string('cleanup_requested_by').nullable();
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('cleanup_requested_by');
    table.dropColumn('cleanup_requested_at');
  });
};
