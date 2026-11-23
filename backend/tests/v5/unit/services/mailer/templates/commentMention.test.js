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

const { src } = require('../../../../helper/path');
const isHtml = require('is-html-content');

const config = require(`${src}/utils/config`);
const commentMention = require(`${src}/services/mailer/templates/commentMention`);

describe('services/mailer/templates/commentMention', () => {
	const data = {
		firstName: 'Alex',
		mentionedBy: 'alice',
		ticketTitle: 'Investigate the issue',
		link: '/v5/dashboard/teamspace/project/t/tickets/template/ticket?models=model',
		domain: 'https://example.com',
	};

	test('should render a comment mention email with a link to the ticket', async () => {
		const html = await commentMention.html(data);

		expect(isHtml(html)).toEqual(true);
		expect(html).toContain('Hi Alex,');
		expect(html).toContain('<strong>alice</strong>');
		expect(html).toContain('<strong>Investigate the issue</strong>');
		expect(html).toContain('href="https://example.com/v5/dashboard/teamspace/project/t/tickets/template/ticket?models=model"');
		expect(html).toContain('Click here to view the comment');
	});

	test('should use the configured base URL when domain is omitted', async () => {
		const html = await commentMention.html({ ...data, domain: undefined });

		expect(html).toContain(`href="${config.getBaseURL()}${data.link}"`);
	});

	test('should require all comment mention data', async () => {
		await expect(commentMention.html({ ...data, link: undefined })).rejects.toThrow();
	});

	test('should use the ticket title in the subject', () => {
		expect(commentMention.subject(data)).toEqual('You were mentioned in a comment on Investigate the issue');
	});
});
