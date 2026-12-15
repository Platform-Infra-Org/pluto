/**
 * Per-project quota limits and the usage last synced from the platform,
 * one row per (project, location). Limits and usage are written by
 * different paths, so they live in separate columns of the same row.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('config_quotas', table => {
    table.string('project').notNullable();
    table.string('location').notNullable();
    table.integer('cpu_cores').notNullable().defaultTo(0);
    table.integer('memory_gib').notNullable().defaultTo(0);
    table.integer('storage_gib').notNullable().defaultTo(0);
    table.float('used_cpu_cores').nullable();
    table.float('used_memory_gib').nullable();
    table.float('used_storage_gib').nullable();
    table.timestamp('used_synced_at').nullable();
    table.timestamp('updated_at').nullable();
    table.string('updated_by').nullable();
    table.primary(['project', 'location']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('config_quotas');
};
