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

import { ITemplate, PropertyDefinition, TemplateModule } from './tickets.types';
import { TicketBaseKeys } from '@/v5/ui/routes/viewer/tickets/tickets.constants';

export const templateAlreadyFetched = (template: ITemplate) => {
	if (!template) return false;
	const fetchedProperties: string[] = Object.values(TicketBaseKeys);
	return fetchedProperties.some((prop) => Object.keys(template).includes(prop));
};

const removeHiddenProperties = (properties: PropertyDefinition[] = []) => (
	properties.filter(({ hiddenOnUI }) => !hiddenOnUI)
);

const removeHiddenPropertiesFromModule = (module: TemplateModule): TemplateModule => {
	if (!module.properties) return module;
	return {
		...module,
		properties: removeHiddenProperties(module.properties),
	};
};

export const removeHiddenPropertiesFromTemplates = (templates: ITemplate[]) => templates.map((template) => {
	const parsedTemplate: ITemplate = { ...template };

	if (template.properties) {
		parsedTemplate.properties = removeHiddenProperties(template.properties);
	}

	if (template.modules) {
		parsedTemplate.modules = template.modules
			.map(removeHiddenPropertiesFromModule)
			.filter(({ properties }) => !properties || properties.length);
	}

	return parsedTemplate;
});

const getPropertyDefault = ({ type, default: defaultValue }: PropertyDefinition) => {
	if (defaultValue != null) return defaultValue;
	switch (type) {
		case 'manyOf':
		case 'tags': return [];
		case 'boolean': return false;
		case 'text':
		case 'longText':
		case 'oneOf': return '';
		default: return null;
	}
};

export const templatePropertiesToTicketProperties = (properties = []) => (
	properties.reduce(
		(ticketProperties, prop) => ({
			...ticketProperties,
			[prop.name]: prop.default ?? getPropertyDefault(prop),
		}),
		{},
	)
);

export const getTemplatePropertiesDefinitions = (template: Partial<ITemplate>): PropertyDefinition[] => {
	if (!template) return [];
	return [
		...(template.properties || []).map((property) => ({ ...property, name: `properties.${property.name}` })),
		...(template.modules || []).flatMap((module) => (module.properties || []).map((property) => ({ ...property, name: `modules.${module.type || module.name}.${property.name}` }))),
	];
};
