exports.up = async function up(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.text('cleanup_origin').nullable();
    table.string('cleanup_registry_entry', 253).nullable();
    table.string('cleanup_payload_hash', 64).nullable();
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('cleanup_payload_hash');
    table.dropColumn('cleanup_registry_entry');
    table.dropColumn('cleanup_origin');
  });
};
