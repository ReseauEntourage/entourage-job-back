'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // One row per zone and staff contact group, saved by an admin from the
      // back office. No backfill: until a line is saved, the hard-coded
      // configuration of `Zones` is served as a fallback.
      await queryInterface.createTable(
        'ZoneReferents',
        {
          id: {
            allowNull: false,
            primaryKey: true,
            type: Sequelize.UUID,
            defaultValue: Sequelize.UUIDV4,
          },
          zone: {
            allowNull: false,
            type: Sequelize.STRING,
          },
          group: {
            allowNull: false,
            type: Sequelize.STRING,
          },
          userId: {
            allowNull: false,
            type: Sequelize.UUID,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'RESTRICT',
          },
          contactEmail: {
            allowNull: false,
            type: Sequelize.STRING,
          },
          updatedById: {
            allowNull: true,
            type: Sequelize.UUID,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL',
          },
          createdAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.NOW,
          },
          updatedAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.NOW,
          },
        },
        { transaction }
      );
      await queryInterface.addConstraint('ZoneReferents', {
        fields: ['zone', 'group'],
        type: 'unique',
        name: 'zone_referents_zone_group_key',
        transaction,
      });
      await queryInterface.addIndex('ZoneReferents', ['userId'], {
        name: 'zone_referents_user_id',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ZoneReferents');
  },
};
