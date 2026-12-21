/**
 *  Copyright (C) 2021 3D Repo Ltd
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

const { UUIDToString, generateUUIDString } = require('../../../../utils/helper/uuids');
const { addExternalFileReference, getFileAsStream, removeFile, storeFileStream } = require('../../../../services/filesManager');
const { addModel, deleteModel, getModelList, getModelMD5Hash } = require('./commons/modelList');
const { addRevision, getRevisionByIdOrTag, getRevisionFormat, getRevisions, updateRevisionStatus } = require('../../../../models/revisions');
const { appendFavourites, deleteFavourites } = require('./commons/favourites');
const { codeExists, templates } = require('../../../../utils/responseCodes');
const { extname, join } = require('path');
const { getContainerById, getContainers, updateModelSettings } = require('../../../../models/modelSettings');

const BundleAssets = require('./commons/assets/bundles');
const Comments = require('./commons/tickets.comments');
const Groups = require('./commons/groups');
const JsonAssets = require('./commons/assets/json');
const TicketGroups = require('./commons/tickets.groups');
const Tickets = require('./commons/tickets');
const Views = require('./commons/views');
const { createReadStream } = require('fs');
const { deleteIfUndefined } = require('../../../../utils/helper/objects');
const fs = require('fs/promises');
const { cn_queue: { shared_storage: sharedDir } } = require('../../../../utils/config');

const { getProjectById } = require('../../../../models/projectSettings');

const { logger } = require('../../../../utils/logger');
const { modelTypes } = require('../../../../models/modelSettings.constants');
const { queueModelUpload } = require('../../../../services/modelProcessing');
const { timestampToString } = require('../../../../utils/helper/dates');

const Containers = { ...Groups, ...Views, ...Tickets, ...Comments, ...TicketGroups, ...JsonAssets, ...BundleAssets };

Containers.addContainer = addModel;

Containers.deleteContainer = deleteModel;

Containers.getContainerList = async (teamspace, project, user, bypassPerms) => {
	const { models } = await getProjectById(teamspace, project, { permissions: 1, models: 1 });
	const modelSettings = await getContainers(teamspace, models, { _id: 1, name: 1, permissions: 1 });

	return getModelList(teamspace, project, user, modelSettings, bypassPerms);
};

Containers.getContainerStats = async (teamspace, project, container) => {
	const stats = await Containers.getMultipleContainersStats(teamspace, project, [container]);

	return stats[container];
};

Containers.getRevisions = async (teamspace, project, container, showVoid) => {
	const revisions = await getRevisions(teamspace, project, container, modelTypes.CONTAINER, showVoid,
		{ _id: 1, author: 1, timestamp: 1, tag: 1, void: 1, desc: 1, rFile: 1 });

	return revisions.map(({ rFile, ...r }) => {
		const format = getRevisionFormat(rFile);
		return { ...r, ...deleteIfUndefined({ format }) };
	});
};

Containers.newRevision = async (teamspace, project, container, data, file) => {
	const { properties: { unit: units } = {} } = await getContainerById(teamspace, container, { 'properties.unit': 1 });
	const sanitizeFileName = (fileName) => fileName.replace(/[ *"/\\[\]:;|=,<>$.]/g, '_');
	const format = file.format || extname(file.originalname).toLowerCase();
	const fileNameSanitized = sanitizeFileName(file.originalname);
	const fileId = `${generateUUIDString()}${fileNameSanitized}`;
	const collection = `${container}.history`;

	try {
		const rev_id = await addRevision(teamspace, project, container, modelTypes.CONTAINER,
			{ ...data, units, author: data.owner, format, rFile: [fileId] });
		const stringRevId = UUIDToString(rev_id);
		const pathToRevFolder = join(sharedDir, stringRevId);

		if (file.readOnly) {
			const refInfo = {
				_id: fileId,
				name: file.originalname,
				rev_id: stringRevId,
				project,
				model: container,
				link: file.path,
				size: file.size,
			};

			await addExternalFileReference(teamspace, `${collection}.ref`, fileId, refInfo);
		} else {
			const fileMeta = { name: file.originalname, rev_id: stringRevId, project, model: container };

			await storeFileStream(teamspace, collection, fileId, createReadStream(file.path), fileMeta);
		}

		const json = {
			teamspace,
			container,
			revId: stringRevId,
			...data,
			format,
			size: file.size,
			fileName: file.originalname,
		};

		await queueModelUpload(teamspace, container, stringRevId, pathToRevFolder, json);
	} catch (err) {
		removeFile(teamspace, collection, fileId, false).catch((cleanUpErr) => {
			logger.logError(`Failed to remove file: ${cleanUpErr}`);
		});

		if (err?.code && codeExists(err.code)) {
			throw err;
		}
	} finally {
		if (!file.readOnly) {
			await fs.rm(file.path).catch((e) => {
				logger.logError(`Failed to delete uploaded file: ${e.message}`);
			});
		}
	}
};

Containers.updateRevisionStatus = (teamspace, project, container, revision, status) => updateRevisionStatus(
	teamspace, project, container, modelTypes.CONTAINER, revision, status);

Containers.downloadRevisionFiles = async (teamspace, container, revision) => {
	const rev = await getRevisionByIdOrTag(teamspace, container, modelTypes.CONTAINER, revision, { rFile: 1 },
		{ includeVoid: true },
	);

	if (!rev.rFile?.length) {
		throw templates.fileNotFound;
	}

	// We currently only support single file fetches
	const fileName = rev.rFile[0];
	const fileNameFormatted = fileName.substr(36).replace(/_([^_]*)$/, '.$1');

	const file = await getFileAsStream(teamspace, `${container}.history.ref`, fileName);
	return { ...file, filename: fileNameFormatted };
};

Containers.appendFavourites = async (username, teamspace, project, favouritesToAdd) => {
	const accessibleContainers = await Containers.getContainerList(teamspace, project, username);
	return appendFavourites(username, teamspace, accessibleContainers, favouritesToAdd);
};

Containers.deleteFavourites = async (username, teamspace, project, favouritesToRemove) => {
	const accessibleContainers = await Containers.getContainerList(teamspace, project, username);
	return deleteFavourites(username, teamspace, accessibleContainers, favouritesToRemove);
};

Containers.updateSettings = updateModelSettings;

Containers.getSettings = (teamspace, container) => getContainerById(teamspace,
	container, { corID: 0, account: 0, permissions: 0 });

Containers.getRevisionMD5Hash = getModelMD5Hash;

Containers.getMultipleContainersStats = async (teamspace, project, containers) => {
	const stats = {};

	const settings = await getContainers(
		teamspace, containers, { _id: 1, name: 1, type: 1, properties: 1, status: 1, errorReason: 1 });

	await Promise.all(settings.map(async (setting) => {
		const revs = await getRevisions(teamspace, project, setting._id, modelTypes.CONTAINER, false,
			{ _id: 1, tag: 1, timestamp: 1 }, { timestamp: -1 });

		stats[setting._id] = {
			type: setting.type,
			code: setting.properties.code,
			status: setting.status,
			unit: setting.properties.unit,
			revisions: {
				total: revs.length,
				lastUpdated: revs[0]?.timestamp,
				latestRevision: revs[0]?.tag || timestampToString(revs[0]?.timestamp?.getTime()),
			},
		};

		if (setting.status === 'failed' && setting.errorReason) {
			stats[setting._id].errorReason = {
				message: setting.errorReason.message,
				timestamp: setting.errorReason.timestamp,
			};
		}
	}));

	return stats;
};

module.exports = Containers;
