const BASE_URL = 'http://localhost:3000/api'; // *** IMPORTANT: Set this to your backend server URL ***
const TOKEN_KEY = 'authToken';

// --- DOM Elements ---
const loginView = document.getElementById('login-view');
const appView = document.getElementById('app-view');
const emailInput = document.getElementById('email-input');
const passwordInput = document.getElementById('password-input');
const registerBtn = document.getElementById('register-btn');
const signinBtn = document.getElementById('signin-btn');
const logoutBtn = document.getElementById('logout-btn');
const authStatusMessage = document.getElementById('auth-status-message');
const todoListContainer = document.getElementById('todo-list-container');
const noTasksMessage = document.getElementById('no-tasks-message');
const taskInput = document.getElementById('task-input');
const addButton = document.getElementById('add-task-btn');
const userEmailDisplay = document.getElementById('user-email-display');
// NEW: due date input element
const dueDateInput = document.getElementById('due-date-input');

let currentToken = localStorage.getItem(TOKEN_KEY);
let currentUserEmail = null;

// NEW: client-side filter state and task cache
let currentFilter = 'all'; // 'all' | 'pending' | 'finished'
let lastTasks = [];

// --- Utility Functions ---

const showView = (viewId) => {
    loginView.classList.toggle('hidden', viewId !== 'login');
    appView.classList.toggle('hidden', viewId !== 'app');
};

const getAuthHeaders = () => {
    return {
        'Content-Type': 'application/json',
        'Authorization': currentToken // Send the JWT token in the Authorization header
    };
};

const handleApiError = (error, defaultMessage) => {
    console.error('API Error:', error);
    authStatusMessage.textContent = error.message || defaultMessage;
    // Clear message after a short delay
    setTimeout(() => { authStatusMessage.textContent = ''; }, 5000);
};

// --- AUTHENTICATION & STATE MANAGEMENT ---

const updateAuthState = (token, email) => {
    currentToken = token;
    currentUserEmail = email;

    if (currentToken && currentUserEmail) {
        localStorage.setItem(TOKEN_KEY, currentToken);
        userEmailDisplay.textContent = currentUserEmail;
        showView('app');
        loadTasks(); // Load tasks immediately upon successful login
    } else {
        localStorage.removeItem(TOKEN_KEY);
        userEmailDisplay.textContent = 'Not Signed In';
        showView('login');
    }
};

const getCredentials = () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();
    if (!email || !password) {
        handleApiError({ message: "Please enter both email and password." });
        return null;
    }
    return { email, password };
};

// --- AUTH API CALLS ---

const handleRegistration = async () => {
    const credentials = getCredentials();
    if (!credentials) return;

    authStatusMessage.textContent = "Registering...";
    try {
        const response = await fetch(`${BASE_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(credentials)
        });

        if (response.ok) {
            authStatusMessage.textContent = "Registration successful! You can now sign in.";
            emailInput.value = '';
            passwordInput.value = '';
        } else {
            const error = await response.text();
            authStatusMessage.textContent = `Registration failed: ${error}`;
        }
    } catch (e) {
        handleApiError(e, "Could not reach server for registration.");
    }
};

const handleSignIn = async () => {
    const credentials = getCredentials();
    if (!credentials) return;

    authStatusMessage.textContent = "Signing in...";
    try {
        const response = await fetch(`${BASE_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(credentials)
        });

        if (response.ok) {
            const data = await response.json();
            authStatusMessage.textContent = "Login successful!";
            updateAuthState(data.token, credentials.email);
            passwordInput.value = ''; // Clear password field
        } else {
            const error = await response.text();
            authStatusMessage.textContent = `Sign in failed: ${error}`;
        }
    } catch (e) {
        handleApiError(e, "Could not reach server for sign-in.");
    }
};

const handleLogout = () => {
    updateAuthState(null, null);
    emailInput.value='';
};

// --- TASK API CALLS (PROTECTED) ---

const loadTasks = async () => {
    try {
        const response = await fetch(`${BASE_URL}/tasks`, {
            method: 'GET',
            headers: getAuthHeaders()
        });

        if (response.ok) {
            const tasks = await response.json();
            lastTasks = tasks || []; // cache tasks for client-side filtering
            renderTasks(lastTasks);
        } else if (response.status === 401) {
            handleApiError({ message: 'Session expired. Please sign in again.' });
            updateAuthState(null, null);
        } else {
            handleApiError(await response.json(), "Failed to load tasks.");
        }
    } catch (e) {
        handleApiError(e, "Network error while loading tasks.");
    }
};

const addTask = async () => {
    const text = taskInput.value.trim();
    const dueDateValue = dueDateInput ? dueDateInput.value : '';
    const dueDate = dueDateValue ? new Date(dueDateValue).toISOString() : null;
    if (!text) return;
    if (!dueDate) {
        showModal("Please select proper date and time!");
        return;}


    try {
        addButton.disabled = true;
        const response = await fetch(`${BASE_URL}/tasks`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ text, completed: false, dueDate })
        });

        if (response.ok) {
            taskInput.value = '';
            if (dueDateInput) dueDateInput.value = ''; // clear due-date input
            loadTasks(); // Reload the list to show the new task
        } else {
            handleApiError(await response.json(), "Failed to add task.");
        }
    } catch (e) {
        handleApiError(e, "Network error while adding task.");
    } finally {
        addButton.disabled = false;
    }
};

const toggleTask = async (taskId, isCompleted) => {
    try {
        // PATCH request to update the task completion status
        const response = await fetch(`${BASE_URL}/tasks/${taskId}`, {
            method: 'PATCH',
            headers: getAuthHeaders(),
            body: JSON.stringify({ completed: !isCompleted }) 
        });

        if (response.ok) {
            loadTasks(); // Reload to reflect the change
        } else {
            handleApiError(await response.json(), "Failed to toggle task status.");
        }
    } catch (e) {
        handleApiError(e, "Network error while toggling task.");
    }
};

const deleteTask = async (taskId) => {
    try {
        const response = await fetch(`${BASE_URL}/tasks/${taskId}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });

        if (response.ok) {
            loadTasks(); // Reload to remove the deleted task
        } else {
            handleApiError(await response.json(), "Failed to delete task.");
        }
    } catch (e) {
        handleApiError(e, "Network error while deleting task.");
    }
};

// NEW: editTask - update task text via PATCH
const editTask = async (taskId, newText) => {
    if (!newText || !newText.trim()) return;
    try {
        const response = await fetch(`${BASE_URL}/tasks/${taskId}`, {
            method: 'PATCH',
            headers: getAuthHeaders(),
            body: JSON.stringify({ text: newText.trim() })
        });

        if (response.ok) {
            loadTasks();
        } else {
            handleApiError(await response.json(), "Failed to edit task.");
        }
    } catch (e) {
        handleApiError(e, "Network error while editing task.");
    }
};

// NEW: format ISO due-date to human readable string
const formatDueDate = (iso) => {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleString();
    } catch {
        return '';
    }
};

// --- RENDERING ---

const renderTasks = (tasks) => {
    todoListContainer.innerHTML = '';

    // apply client-side filter
    const filtered = tasks.filter(task => {
        if (currentFilter === 'all') return true;
        if (currentFilter === 'pending') return !task.completed;
        if (currentFilter === 'finished') return task.completed;
        return true;
    });

    // Sort: pending first, then by due date (earlier first), then createdAt
    filtered.sort((a, b) => {
        if (a.completed !== b.completed) {
            return a.completed ? 1 : -1;
        }
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        if (aDue !== bDue) return aDue - bDue;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

    noTasksMessage.classList.toggle('hidden', filtered.length > 0);

    filtered.forEach(task => {
        const taskElement = document.createElement('div');
        taskElement.className = 'flex items-center justify-between p-4 bg-gray-50 hover:bg-gray-100 rounded-xl shadow-sm transition duration-150';
        const textClass = task.completed ? 'line-through text-gray-500' : 'text-gray-800';

        // prepare due-date HTML
        const dueHtml = task.dueDate ? `<div class="due-date ml-4 text-xs text-gray-400">DUE: ${formatDueDate(task.dueDate)}</div>` : '';

        taskElement.innerHTML = `
            <label class="flex items-start flex-grow cursor-pointer">
                <input type="checkbox" ${task.completed ? 'checked' : ''} class="task-checkbox h-5 w-5 text-blue-600 border-gray-300 rounded focus:ring-blue-500" aria-label="Toggle task completion">
                <div class="ml-4 w-full">
                    <div class="text-lg ${textClass} break-words transition-all duration-300 task-text" title="Double-click to edit">${task.text}</div>
                    ${dueHtml}
                </div>
            </label>
            <button class="delete-btn text-gray-400 hover:text-red-500 transition duration-150 ml-4 p-1 rounded-full hover:bg-red-50" title="Delete Task">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
                  <path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm4 0a1 1 0 10-2 0v6a1 1 0 102 0V8z" clip-rule="evenodd" />
                </svg>
            </button>
        `;

        const checkbox = taskElement.querySelector('.task-checkbox');
        const deleteBtn = taskElement.querySelector('.delete-btn');
        const textSpan = taskElement.querySelector('.task-text');

        // Toggle
        checkbox.addEventListener('change', () => {
            toggleTask(task._id, task.completed);
        });

        // Delete
        deleteBtn.addEventListener('click', () => {
            deleteTask(task._id);
        });

        // Edit-in-place (double-click on the text)
        textSpan.addEventListener('dblclick', () => {
            // create input and replace span
            const input = document.createElement('input');
            input.type = 'text';
            input.value = task.text;
            // added edit-input class for targeted styling
            input.className = 'edit-input ml-4 text-lg p-2 w-full bg-black text-white border border-gray-700';
            textSpan.replaceWith(input);
            input.focus();
            // select all
            input.setSelectionRange(0, input.value.length);

            const commit = () => {
                const newText = input.value.trim();
                if (newText && newText !== task.text) {
                    editTask(task._id, newText);
                } else {
                    // revert UI if no change
                    input.replaceWith(textSpan);
                }
            };
            const cancel = () => {
                input.replaceWith(textSpan);
            };

            input.addEventListener('blur', commit);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    input.blur();
                } else if (e.key === 'Escape') {
                    cancel();
                }
            });
        });

        todoListContainer.appendChild(taskElement);
    });
};

// --- INITIALIZATION & EVENT LISTENERS ---

document.addEventListener('DOMContentLoaded', () => {
    // Auth listeners
    registerBtn.addEventListener('click', handleRegistration);
    signinBtn.addEventListener('click', handleSignIn);
    logoutBtn.addEventListener('click', handleLogout);
    
    // Task listeners
    addButton.addEventListener('click', addTask);
    taskInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            addTask();
        }
    });

    // NEW: filter buttons wiring
    const filterButtons = document.querySelectorAll('.filter-btn');
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            // update state
            currentFilter = btn.getAttribute('data-filter');
            // update active classes
            filterButtons.forEach(b => b.classList.remove('active-filter-btn'));
            btn.classList.add('active-filter-btn');
            // re-render from cached tasks
            renderTasks(lastTasks);
        });
    });

    // Check for existing token on load
    if (currentToken) {
        // Attempt to load tasks if a token exists (assumes token is valid)
        // A more robust app would have a /verify-token endpoint here
        const email = prompt("Enter your email again to confirm session:", "");
        if (email) {
            updateAuthState(currentToken, email);
        } else {
            updateAuthState(null, null);
        }
    } else {
        showView('login');
    }
});
