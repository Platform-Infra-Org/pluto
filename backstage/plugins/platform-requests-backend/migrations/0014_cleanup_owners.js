/** Resource owners supplement the Template owner for cleanup access. */
exports.up = async function up(knex) {
  await knex.schema.createTable('platform_request_cleanup_owners', table => {
    table.integer('request_id').notNullable().references('id').inTable('platform_requests').onDelete('CASCADE');
    table.string('owner_ref').notNullable();
    table.string('user_actor').nullable().index();
    table.primary(['request_id', 'owner_ref']);
    table.index('owner_ref');
  });
};
exports.down = async function down(knex) {
  await knex.schema.dropTable('platform_request_cleanup_owners');
};
