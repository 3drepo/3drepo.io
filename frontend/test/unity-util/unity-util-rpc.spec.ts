import axios from 'axios';
import { fetchUser } from '../../src/v5/services/api/currentUser';
import '../../src/globals/unity-util-rpc';

jest.mock('../../src/v5/services/api/currentUser', () => ({
	fetchUser: jest.fn(),
}));

jest.mock('../../src/v4/services/clientConfig', () => ({
	clientConfigService: {
		GET_API: 'get',
		apiUrl: (_method: string, path: string) => `https://api.example.com/${path}`,
	},
}));

const mockFetchUser = fetchUser as jest.MockedFunction<typeof fetchUser>;

describe('UnityUtilRPC.connect', () => {
	let socket: WebSocket;
	let send: jest.SpyInstance;
	let close: jest.SpyInstance;
	let socketConstructor: jest.SpyInstance;
	let originalCsrfHeader: typeof axios.defaults.headers['X-CSRF-TOKEN'];

	beforeEach(() => {
		originalCsrfHeader = axios.defaults.headers['X-CSRF-TOKEN'];
		const events = new EventTarget();
		socket = Object.assign(events, {
			CONNECTING: WebSocket.CONNECTING,
			OPEN: WebSocket.OPEN,
			CLOSING: WebSocket.CLOSING,
			CLOSED: WebSocket.CLOSED,
			binaryType: 'blob' as BinaryType,
			bufferedAmount: 0,
			extensions: '',
			protocol: '',
			readyState: WebSocket.CONNECTING,
			url: 'wss://bridge.example.com/',
			onopen: null,
			onclose: null,
			onerror: null,
			onmessage: null,
			send: jest.fn(),
			close: jest.fn(),
		});
		send = jest.spyOn(socket, 'send');
		close = jest.spyOn(socket, 'close');
		socketConstructor = jest.spyOn(window, 'WebSocket').mockImplementation(() => socket);
		Object.assign(socketConstructor, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
		mockFetchUser.mockResolvedValue({
			username: 'test',
			firstName: 'Test',
			lastName: 'User',
			email: 'test@example.com',
			apiKey: 'test-key',
		});
	});

	afterEach(() => {
		if (originalCsrfHeader === undefined) {
			delete axios.defaults.headers['X-CSRF-TOKEN'];
		} else {
			axios.defaults.headers['X-CSRF-TOKEN'] = originalCsrfHeader;
		}
		jest.restoreAllMocks();
		jest.resetAllMocks();
	});

	it('sends the API key as an authentication message when the socket opens', async () => {
		const connection = await window.UnityUtilRPC.connect('wss://bridge.example.com');

		expect(fetchUser).toHaveBeenCalledTimes(1);
		expect(socketConstructor).toHaveBeenCalledWith('wss://bridge.example.com');
		expect(connection.socket).toBe(socket);
		expect(send).not.toHaveBeenCalled();

		socket.dispatchEvent(new Event('open'));
		expect(send).toHaveBeenCalledWith(JSON.stringify({ type: 'authenticate', token: 'test-key' }));
	});

	it('sets the CSRF header from the current cookie before fetching the user', async () => {
		const cookie = jest.spyOn(document, 'cookie', 'get').mockReturnValue('csrf_token=first%20token');
		mockFetchUser.mockImplementation(async () => {
			expect(axios.defaults.headers['X-CSRF-TOKEN']).toBe('first token');
			return { username: 'test', firstName: 'Test', lastName: 'User', email: 'test@example.com', apiKey: 'key' };
		});

		await window.UnityUtilRPC.connect('wss://bridge.example.com');

		cookie.mockReturnValue('csrf_token=updated%20token');
		mockFetchUser.mockImplementation(async () => {
			expect(axios.defaults.headers['X-CSRF-TOKEN']).toBe('updated token');
			return { username: 'test', firstName: 'Test', lastName: 'User', email: 'test@example.com', apiKey: 'key' };
		});

		await window.UnityUtilRPC.connect('wss://bridge.example.com');
		expect(mockFetchUser).toHaveBeenCalledTimes(2);
	});

	it('sends the CSRF header on the profile HTTP request', async () => {
		jest.spyOn(document, 'cookie', 'get').mockReturnValue('csrf_token=profile-token');
		const actualUserApi = jest.requireActual<typeof import('../../src/v5/services/api/currentUser')>(
			'../../src/v5/services/api/currentUser',
		);
		mockFetchUser.mockImplementation(actualUserApi.fetchUser);
		const originalAdapter = axios.defaults.adapter;
		const adapter = jest.fn(async (config) => ({
			data: { username: 'test', firstName: 'Test', lastName: 'User', email: 'test@example.com', apiKey: 'key' },
			status: 200,
			statusText: 'OK',
			headers: {},
			config,
		}));
		axios.defaults.adapter = adapter;

		try {
			await window.UnityUtilRPC.connect('wss://bridge.example.com');
			expect(adapter).toHaveBeenCalledTimes(1);
			expect(adapter.mock.calls[0][0].url).toBe('https://api.example.com/v5/user');
			expect(adapter.mock.calls[0][0].headers['X-CSRF-TOKEN']).toBe('profile-token');
			expect(adapter.mock.calls[0][0].withCredentials).toBe(true);
		} finally {
			axios.defaults.adapter = originalAdapter;
		}
	});

	it('rejects without opening a socket when the user has no API key', async () => {
		mockFetchUser.mockResolvedValue({
			username: 'test',
			firstName: 'Test',
			lastName: 'User',
			email: 'test@example.com',
		});

		await expect(window.UnityUtilRPC.connect('wss://bridge.example.com'))
			.rejects.toThrow('The current user does not have a 3D Repo API key');
		expect(socketConstructor).not.toHaveBeenCalled();
	});

	it('propagates profile errors without opening a socket', async () => {
		mockFetchUser.mockRejectedValue(new Error('Profile unavailable'));

		await expect(window.UnityUtilRPC.connect('wss://bridge.example.com'))
			.rejects.toThrow('Profile unavailable');
		expect(socketConstructor).not.toHaveBeenCalled();
	});

	it('removes the open listener when closed before the socket opens', async () => {
		const connection = await window.UnityUtilRPC.connect('wss://bridge.example.com');
		connection.close();

		expect(close).toHaveBeenCalledTimes(1);
		socket.dispatchEvent(new Event('open'));
		expect(send).not.toHaveBeenCalled();
	});

	it.each([
		['{', -32700, 'Parse error'],
		[JSON.stringify({ jsonrpc: '1.0', method: 'test', id: 1 }), -32600, 'Invalid Request'],
		['[]', -32600, 'Invalid Request'],
	])('logs invalid messages and still sends an error response', async (data, code, message) => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
		await window.UnityUtilRPC.connect('wss://bridge.example.com');
		Object.defineProperty(socket, 'readyState', { value: WebSocket.OPEN });

		socket.dispatchEvent(new MessageEvent('message', { data }));
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(consoleError).toHaveBeenCalledWith('UnityUtilRPC invalid request:', { code, message });
		expect(send).toHaveBeenCalledWith(JSON.stringify({
			jsonrpc: '2.0',
			id: null,
			error: { code, message },
		}));
	});

	it.each([-32600, -32601, -32603])('logs RPC error responses without replying', async (code) => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
		await window.UnityUtilRPC.connect('wss://bridge.example.com');
		Object.defineProperty(socket, 'readyState', { value: WebSocket.OPEN });
		const error = { code, message: 'Remote error', data: 'details' };

		socket.dispatchEvent(new MessageEvent('message', {
			data: JSON.stringify({ jsonrpc: '2.0', id: null, error }),
		}));
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(consoleError).toHaveBeenCalledWith('UnityUtilRPC received an RPC error:', error);
		expect(send).not.toHaveBeenCalled();
	});

	it('logs batch RPC errors while continuing to process other requests', async () => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
		await window.UnityUtilRPC.connect('wss://bridge.example.com');
		Object.defineProperty(socket, 'readyState', { value: WebSocket.OPEN });
		const error = { code: -32600, message: 'Invalid Request' };

		socket.dispatchEvent(new MessageEvent('message', {
			data: JSON.stringify([
				{ jsonrpc: '2.0', id: null, error },
				{ jsonrpc: '1.0', method: 'test', id: 1 },
			]),
		}));
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(consoleError).toHaveBeenCalledWith('UnityUtilRPC received an RPC error:', error);
		expect(send).toHaveBeenCalledWith(JSON.stringify([
			{ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } },
		]));
	});
});
