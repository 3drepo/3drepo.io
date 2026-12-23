/**
 *  Copyright (C) 2026 3D Repo Ltd
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Affero General Public License as
 *  published by the Free Software Foundation, either version 3 of the
 *  License, or (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Affero General Public License for more details.
 *
 *  You should have received a copy of the GNU Affero General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

const { determineTestGroup } = require('../../helper/utils');
const {
	db: { reset: resetDB },
	generateRandomString,
} = require('../../helper/services');

const { src, utilScripts } = require('../../helper/path');

const DBHandler = require(`${src}/handler/db`);
const { INTERNAL_DB } = require(`${src}/handler/db.constants`);
const { generateUUID } = require(`${src}/utils/helper/uuids`);

const RemoveOldNotifications = require(`${utilScripts}/notifications/removeOldNotifications`);

const NOTIFICATIONS_COL = 'notifications';

const generateNotification = (daysAgo) => {
	const date = new Date();
	date.setDate(date.getDate() - daysAgo);

	return {
		_id: generateUUID(),
		user: generateRandomString(),
		type: 'TICKET_UPDATED',
		timestamp: date,
		data: { teamspace: generateRandomString() },
	};
};

const setupData = async () => {
	const notifications = [
		generateNotification(1),
		generateNotification(10),
		generateNotification(15),
		generateNotification(20),
		generateNotification(25),
		generateNotification(35),
		generateNotification(65),
		generateNotification(125),
	];

	await DBHandler.insertMany(INTERNAL_DB, NOTIFICATIONS_COL, notifications);
	return notifications;
};

const runTest = () => {
	describe('Remove old notifications', () => {
		let notifications;

		beforeEach(async () => {
			await resetDB();
			notifications = await setupData();
		});

		test('should remove notifications older than 2 months if argument is provided', async () => {
			await RemoveOldNotifications.run(2);

			const recentNotifications = notifications.slice(0, 6);
			const oldNotifications = notifications.slice(6, 8);

			const remaining = await DBHandler.find(INTERNAL_DB, NOTIFICATIONS_COL, {}, { _id: 1 });
			const remainingIds = remaining.map(({ _id }) => _id.toString());

			oldNotifications.forEach(({ _id }) => {
				expect(remainingIds).not.toContain(_id.toString());
			});

			recentNotifications.forEach(({ _id }) => {
				expect(remainingIds).toContain(_id.toString());
			});
		});

		test('should remove notifications older than a month if argument is not provided', async () => {
			await RemoveOldNotifications.run();

			const recentNotifications = notifications.slice(0, 5);
			const oldNotifications = notifications.slice(5, 7);

			const remaining = await DBHandler.find(INTERNAL_DB, NOTIFICATIONS_COL, {}, { _id: 1 });
			const remainingIds = remaining.map(({ _id }) => _id.toString());

			oldNotifications.forEach(({ _id }) => {
				expect(remainingIds).not.toContain(_id.toString());
			});

			recentNotifications.forEach(({ _id }) => {
				expect(remainingIds).toContain(_id.toString());
			});
		});

		test('should fail if a non integer argument is provided', async () => {
			await expect(RemoveOldNotifications.run('invalid')).rejects.toThrow();

			const remaining = await DBHandler.find(INTERNAL_DB, NOTIFICATIONS_COL, {}, { _id: 1 });
			const remainingIds = remaining.map(({ _id }) => _id.toString());
			expect(remainingIds.length).toBe(notifications.length);
		});

		test('should fail if a negative integer argument is provided', async () => {
			await expect(RemoveOldNotifications.run(-1)).rejects.toThrow();

			const remaining = await DBHandler.find(INTERNAL_DB, NOTIFICATIONS_COL, {}, { _id: 1 });
			const remainingIds = remaining.map(({ _id }) => _id.toString());
			expect(remainingIds.length).toBe(notifications.length);
		});
	});
};

describe(determineTestGroup(__filename), () => {
	runTest();
	afterAll(DBHandler.disconnect);
});
