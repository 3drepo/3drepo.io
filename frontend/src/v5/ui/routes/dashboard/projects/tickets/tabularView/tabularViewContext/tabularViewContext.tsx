/**
 *  Copyright (C) 2025 3D Repo Ltd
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

import { createContext, Dispatch, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { DashboardTicketsParams } from '@/v5/ui/routes/routes.constants';
import { FederationsHooksSelectors, ProjectsHooksSelectors } from '@/v5/services/selectorsHooks';
import { TicketsActionsDispatchers } from '@/v5/services/actionsDispatchers';
import { ITicket, PropertyTypeDefinition } from '@/v5/store/tickets/tickets.types';
import { selectPropertyFetched } from '@/v5/store/tickets/tickets.selectors';
import { getState } from '@/v5/helpers/redux.helpers';
import { NONE_OPTION } from '@/v5/store/tickets/ticketsGroups.helpers';
import { useSearchParam } from '@/v5/ui/routes/useSearchParam';
import { groupByProperties } from '@/v5/store/tickets/tickets.helpers';
import { getTemplatePropertiesDefinitions } from '@/v5/store/tickets/ticketsTemplates.helpers';

export interface TabularViewContextProps {
	getPropertyType: (name: string) => PropertyTypeDefinition;
	isJobAndUsersType: (name: string) => boolean;
	groupByProperties: string[],
	groupBy: string,
	setGroupBy: (groupBy: React.SetStateAction<string>) => void;
	fetchColumn: (name: string, tickets: ITicket[]) => void;
	setSelectedIds: Dispatch<React.SetStateAction<Set<string>>>
	selectedIds: Set<string>;
	onBulkEdit: () => void;
}

const defaultValue: TabularViewContextProps = {
	getPropertyType: () => null,
	isJobAndUsersType: () => false,
	groupByProperties: [],
	groupBy: '',
	setGroupBy: () => {},
	fetchColumn: () => {},
	setSelectedIds: () => {},
	selectedIds: new Set([]),
	onBulkEdit: () => {},
};
export const TabularViewContext = createContext(defaultValue);
TabularViewContext.displayName = 'TabularViewContext';

interface Props {
	children: any;
}
export const TabularViewContextComponent = ({ children }: Props) => {
	const [groupBy, setGroupBy] = useSearchParam('groupBy');
	const { teamspace, project, template: templateId } = useParams<DashboardTicketsParams>();
	const isFed = FederationsHooksSelectors.selectIsFederation();
	const template = ProjectsHooksSelectors.selectCurrentProjectTemplateById(templateId);

	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const definitionsAsArray = getTemplatePropertiesDefinitions(template);
	const definitionsAsObject = definitionsAsArray.reduce(
		(acc, { name, ...definition }) => ({ ...acc, [name]: definition }),
		{},
	);

	const onBulkEdit = () => {
		// eslint-disable-next-line no-console
		console.log('Editting these ids...', selectedIds);
	};

	const fetchColumn = (name, tickets: ITicket[]) => {
		const idsByModelId = tickets
			.filter(({ _id }) => !selectPropertyFetched(getState(), _id, name))
			.reduce((acc, { _id: ticketId, modelId }) => {
				if (!acc[modelId]) {
					acc[modelId] = [];
				}
				acc[modelId].push(ticketId);
				return acc;
			},  {} ) as Record<string, string[]>;

		Object.keys(idsByModelId).map((modelId) => {
			const isFederation = isFed(modelId);
			TicketsActionsDispatchers.fetchTicketsProperties(
				teamspace,
				project,
				modelId,
				isFederation,
				[name],
			);
		});
	};

	const getPropertyType = (name: string) => definitionsAsObject[name]?.type as PropertyTypeDefinition;
	const isJobAndUsersType = (name: string) => (
		definitionsAsObject[name]?.values === 'jobsAndUsers'
		|| ['properties.Owner', 'properties.Assignees'].includes(name)
	);

	useEffect(() => {
		setSelectedIds(new Set());
	}, [templateId]);
	
	return (
		<TabularViewContext.Provider value={{
			getPropertyType,
			isJobAndUsersType,
			groupByProperties: groupByProperties(definitionsAsArray),
			groupBy: groupBy || NONE_OPTION,
			setGroupBy,
			fetchColumn,
			setSelectedIds,
			selectedIds,
			onBulkEdit,
		}}>
			{children}
		</TabularViewContext.Provider>
	);
};
