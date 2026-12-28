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

const Rules = require('./rules');

const Yup = require('yup');
const { idTypes } = require('../models/metadata.constants');
const { types } = require('../utils/helper/yup');

const Group = {};

// NOTE: this is the v4 legacy schema - If you're after groups in tickets, see tickets schema.

const objectEntryValidator = Yup.object().shape({
	account: types.strings.username.required(),
	model: types.id.required(),
	shared_ids: Yup.array().of(types.id).min(1).optional(),
	dwg_ids: Yup.array().of(types.strings.code).min(1).optional(),
	revit_ids: Yup.array().of(Yup.number()).min(1).optional(),
	ifc_guids: Yup.array().of(Yup.string().length(22)).min(1).optional(),
}).test(
	'Object item check',
	`Can only contain either ${idTypes.IFC}, ${idTypes.DWG}, ${idTypes.REVIT} or shared_ids`,
	(value) => {
		const idCollections = ['shared_ids', idTypes.IFC, idTypes.DWG, idTypes.REVIT];
		return idCollections.filter((field) => value[field]).length === 1;
	},
);

const schema = (group) => {
	const rulesOrObjects = group.rules
		? { rules: Rules.schema.required() }
		: { objects: Yup.array().of(objectEntryValidator).min(1).required() };

	const output = Yup.object().shape({
		_id: types.id.required(),
		color: types.colorArr.required(),
		name: types.strings.title,
		author: types.strings.username.required(),
		createdAt: types.timestamp.required(),
		description: types.strings.longDescription.optional(),
		updatedAt: types.timestamp.optional().default(group.createdAt),
		updatedBy: types.strings.username.optional().default(group.author),
		...rulesOrObjects,

	}).noUnknown()
		.required()
		.test(
			'Group validation',
			'Should contains either rules or objects',
			(value) => (value.rules && !value.objects) || (!value.rules && value.objects),
		);

	return output;
};

Group.validateSchema = (group) => schema(group).validate(group);

Group.castSchema = (group) => {
	const groupToCast = { ...group };
	groupToCast.updatedAt = groupToCast.updatedAt || groupToCast.createdAt;
	return schema(groupToCast).cast(groupToCast, { assert: false });
};

module.exports = Group;
