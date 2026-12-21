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

const Path = require('path');
const { v5Path } = require('../../../interop');

const { getUsersByQuery } = require(`${v5Path}/models/users`);
const { ADMIN_DB } = require(`${v5Path}/handler/db.constants`);
const { aggregate } = require(`${v5Path}/handler/db`);
const { sendEmail } = require(`${v5Path}/services/mailer`);
const { templates } = require(`${v5Path}/services/mailer/mailer.constants`);
const { logger } = require(`${v5Path}/utils/logger`);

const INVITATIONS_COL = 'invitations';
const DEFAULT_EXPIRATION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const sendEmailToUser = async (template, to, data) => {
	try {
		await sendEmail(template, to, data);
		return true;
	} catch (err) {
		logger.logError(`Failed to send ${template} email to ${to}: ${err.message}`);
		return false;
	}
};

const getDaysLeft = (invitedAt, expirationDays) => {
	const expiresAt = new Date(invitedAt).getTime() + expirationDays * DAY_MS;
	return Math.ceil((expiresAt - Date.now()) / DAY_MS);
};

const sendEmailToInvitee = async ({ teamspace, invitee, daysToExpire }) => {
	const sent = await sendEmailToUser(templates.INVITEE_REMINDER.name, invitee,
		{ teamspace, firstName: invitee, daysToExpire });

	if (sent) {
		logger.logInfo(`Sent reminder email to invitee ${invitee} for teamspace ${teamspace}`);
	}
};

const sendEmailsToInviters = async (inviterMap) => {
	const inviters = await getUsersByQuery(
		{ user: { $in: [...inviterMap.keys()] } },
		{ user: 1, 'customData.email': 1, 'customData.firstName': 1 },
	);

	const inviterDataMap = new Map(inviters.map((u) => [u.user, u.customData]));

	await Promise.all([...inviterMap.entries()].map(async ([user, invitees]) => {
		const inviter = inviterDataMap.get(user);
		if (!inviter) {
			logger.logWarning(`Inviter ${user} not found`);
			return;
		}

		const { email, firstName } = inviter;
		await Promise.all(invitees.map(async ({ invitee, teamspace }) => {
			const sent = await sendEmailToUser(templates.INVITER_REMINDER.name, email,
				{ teamspace, firstName, invitee });

			if (sent) {
				logger.logInfo(`Sent reminder email to inviter ${user} for teamspace ${teamspace} and invitee ${invitee}`);
			}
		}));
	}));
};

const getPendingInvitations = (teamspace, expirationDays) => {
	const expirationDate = new Date(Date.now() - expirationDays * DAY_MS);

	return aggregate(ADMIN_DB, INVITATIONS_COL, [
		...(teamspace ? [{ $match: { 'teamSpaces.teamspace': teamspace } }] : []),
		{ $unwind: '$teamSpaces' },
		{ $match: {
			'teamSpaces.invitedAt': { $gt: expirationDate },
			'teamSpaces.invitedBy': { $exists: true },
			...(teamspace ? { 'teamSpaces.teamspace': teamspace } : {}),
		} },
		{ $project: {
			_id: 0,
			teamspace: '$teamSpaces.teamspace',
			invitee: '$_id',
			invitedBy: '$teamSpaces.invitedBy',
			invitedAt: '$teamSpaces.invitedAt',
		} },
	]);
};

const run = async (teamspaceArg, expirationDaysArg = DEFAULT_EXPIRATION_DAYS) => {
	const invitations = await getPendingInvitations(teamspaceArg, expirationDaysArg);
	const inviterMap = new Map();

	await Promise.all(invitations.map(async ({ teamspace, invitee, invitedBy, invitedAt }) => {
		const daysToExpire = getDaysLeft(invitedAt, expirationDaysArg);

		if (daysToExpire === 1) {
			if (!inviterMap.has(invitedBy)) {
				inviterMap.set(invitedBy, []);
			}

			inviterMap.get(invitedBy).push({ invitee, teamspace });
		}

		await sendEmailToInvitee({ teamspace, invitee, daysToExpire });
	}));

	if (inviterMap.size > 0) {
		await sendEmailsToInviters(inviterMap);
	}
};

const genYargs = /* istanbul ignore next */ (yargs) => {
	const commandName = Path.basename(__filename, Path.extname(__filename));

	const argsSpec = (subYargs) => subYargs.option('teamspace',
		{
			describe: 'teamspace to check',
			type: 'string',
			demandOption: false,
		}).option('expirationDays',
		{
			describe: 'number of days before invitation expires',
			type: 'number',
			demandOption: false,
		});

	return yargs.command(commandName,
		'Remind invitees and inviters about pending invitations in a teamspace',
		argsSpec,
		({ teamspace, expirationDays }) => run(teamspace, expirationDays));
};

module.exports = {
	run,
	genYargs,
};
