/** Preserve verified CREATE provenance separately from the cleanup importer. */
exports.up = async function up(knex) {
  if (await knex.schema.hasColumn('platform_requests', 'source_request_id')) return;
  await knex.schema.alterTable('platform_requests', table => {
    table.integer('source_request_id').nullable();
    table.string('resource_requester').nullable().index();
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('source_request_id');
    table.dropColumn('resource_requester');
  });
};
