'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // One row per support message a coach successfully sent from the
      // year-end support campaign. It enforces the single use of the campaign
      // and is the source for measuring it. No backfill: the table starts empty.
      await queryInterface.createTable(
        'CoachSupportCampaignSends',
        {
          id: {
            allowNull: false,
            primaryKey: true,
            type: Sequelize.UUID,
            defaultValue: Sequelize.UUIDV4,
          },
          coachId: {
            allowNull: false,
            type: Sequelize.UUID,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          candidateId: {
            allowNull: false,
            type: Sequelize.UUID,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          conversationId: {
            allowNull: false,
            type: Sequelize.UUID,
            references: { model: 'Conversations', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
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
      await queryInterface.addConstraint('CoachSupportCampaignSends', {
        fields: ['coachId', 'candidateId'],
        type: 'unique',
        name: 'coach_support_campaign_sends_coach_id_candidate_id_key',
        transaction,
      });
      await queryInterface.addIndex('CoachSupportCampaignSends', ['coachId'], {
        name: 'coach_support_campaign_sends_coach_id',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('CoachSupportCampaignSends');
  },
};
