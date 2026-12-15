# ResolveIQ
## Intelligent Customer Support & Ticket Management System

**Project Type:** Full-Stack Web Application  
**Technology Stack:** MongoDB, Express.js, React.js, Node.js  
**Frontend:** React.js, Tailwind CSS  
**Backend:** Node.js, Express.js  
**Database:** MongoDB with Mongoose  
**Authentication:** JWT and bcrypt  
**Project Version:** 1.0

---

# 1. Project Overview

## 1.1 Introduction

ResolveIQ is a full-stack customer support management platform designed to help businesses efficiently handle customer complaints, service requests and technical issues.

Organizations often receive customer complaints through emails, phone calls and other communication channels. Managing these requests manually creates several challenges, including delayed responses, incorrect ticket assignments, poor issue prioritization and a lack of visibility into support team performance.

ResolveIQ addresses these challenges by providing a centralized ticket management platform that enables customers to raise support requests, support agents to manage and resolve assigned tickets, and administrators to monitor the entire support operation.

The platform incorporates intelligent ticket categorization, priority recommendations, automated agent assignment, SLA monitoring and analytics to improve the efficiency of customer support operations.

## 1.2 Vision

To develop an intelligent and scalable customer support platform that reduces manual workload, improves ticket resolution efficiency and provides businesses with better visibility into their customer support operations.

## 1.3 Primary Objectives

1. Centralize customer complaints and support requests.
2. Automate ticket categorization and priority recommendations.
3. Distribute tickets efficiently among available support agents.
4. Track response deadlines through SLA management.
5. Improve transparency through ticket status tracking.
6. Provide administrators with actionable performance analytics.
7. Maintain secure access through role-based authorization.

---

# 2. Problem Statement

Customer support teams frequently face operational difficulties when managing large volumes of customer requests.

The major problems include:

### 2.1 Unorganized Complaint Management

Customer complaints are often distributed across different communication channels, making them difficult to track and manage.

### 2.2 Incorrect Ticket Prioritization

Critical issues may remain unnoticed among less important requests, resulting in delayed resolution of urgent customer problems.

### 2.3 Manual Ticket Assignment

Administrators must manually identify appropriate support agents and assign tickets based on their expertise and availability.

### 2.4 Delayed Issue Resolution

Without response deadlines and escalation mechanisms, tickets can remain unresolved for extended periods.

### 2.5 Lack of Performance Visibility

Managers often lack centralized information about ticket volume, agent workload, resolution times and unresolved complaints.

## Proposed Solution

ResolveIQ introduces a centralized and intelligent ticket management workflow.

The system automatically categorizes incoming tickets, recommends priorities, identifies suitable agents and monitors response deadlines.

Administrators can monitor support operations through a centralized dashboard, while customers and agents can communicate through individual ticket threads.

---

# 3. Target Users and Roles

The application will support three primary user roles.

## 3.1 Customer

Customers use the platform to submit complaints and monitor their resolution.

Responsibilities:
- Register and log in.
- Create support tickets.
- Provide issue descriptions.
- View submitted tickets.
- Track ticket status.
- Communicate with support agents.
- Reopen eligible resolved tickets.

## 3.2 Support Agent

Support agents handle customer complaints assigned to them.

Responsibilities:
- View assigned tickets.
- Review ticket descriptions.
- Update ticket status.
- Communicate with customers.
- Add internal notes.
- Resolve customer issues.
- Monitor personal workload.

## 3.3 Administrator

Administrators manage the entire support operation.

Responsibilities:
- View all tickets.
- Manage customers and agents.
- Assign tickets.
- Monitor agent workload.
- Configure ticket priorities and SLA targets.
- Monitor overdue tickets.
- View analytics and performance reports.

---

# 4. Core Features and Functional Requirements

## 4.1 Authentication and Authorization

The application will implement secure authentication.

Features:
- User registration.
- User login and logout.
- Password hashing using bcrypt.
- JWT-based authentication.
- Protected frontend routes.
- Backend authentication middleware.
- Role-based authorization.

Security requirements:

- Passwords must never be stored in plaintext.
- Protected APIs must validate JWT tokens.
- Customers must only access their own tickets.
- Agents must only modify tickets assigned to them, except for explicitly authorized administrative operations.
- Administrators can access authorized management operations.

## 4.2 Ticket Management

Ticket management is the primary module.

Customers can create tickets by providing:

- Ticket title.
- Detailed description.
- Issue category.
- Optional attachment.
- Priority preference (optional).

The system generates a unique ticket identifier.

Example:

Ticket ID: TKT-1024

Category: Payment

Priority: High

Status: Open

Created By: Customer

Assigned To: Unassigned

Functionalities:
- Create tickets.
- View ticket details.
- Update eligible ticket information.
- Delete or cancel tickets according to business rules.
- Search tickets.
- Filter tickets by status, category and priority.
- Sort tickets by creation date and deadline.

## 4.3 Intelligent Ticket Categorization

The system should identify the type of problem described by the customer.

Initial categories:

1. Payment Issues
2. Technical Issues
3. Account and Login Issues
4. Delivery Issues
5. Refund Requests
6. General Enquiries

Example:

Customer submits:

"My payment was deducted, but my order was not confirmed."

Expected classification:

Category: Payment Issues

Suggested Priority: High

The first implementation will use a rule-based classification engine with keyword matching and configurable rules.

This avoids dependency on an external AI service and makes the classification logic explainable and testable.

The categorization module should be designed so that a machine-learning or LLM-based classifier can be integrated in a future version.

## 4.4 Intelligent Priority Recommendation

The system recommends ticket priorities based on the content and nature of the complaint.

Priority levels:

- Critical
- High
- Medium
- Low

Example rules:

| Condition | Suggested priority |
|---|---|
| Service completely unavailable | Critical |
| Payment deducted but order failed | High |
| Account access problem | High |
| General information request | Low |
| Minor feature-related issue | Medium |

The system should distinguish between a recommended priority and the final assigned priority.

Administrators and authorized agents may override recommendations when necessary.

## 4.5 Intelligent Agent Assignment

ResolveIQ should recommend appropriate agents based on ticket category and workload.

Agent attributes:

- Supported categories.
- Current assigned ticket count.
- Availability status.
- Active workload.

Assignment workflow:

1. Customer submits a ticket.
2. System identifies the ticket category.
3. System identifies eligible agents.
4. System evaluates their active workload.
5. System recommends an agent with suitable expertise and lower workload.
6. Ticket is assigned according to the assignment policy.

The administrator should be able to manually override the recommended assignment.

The initial version will use a deterministic assignment algorithm rather than complex machine learning.

## 4.6 SLA Management

Service Level Agreement (SLA) tracking helps businesses ensure that customer complaints receive timely responses.

Example response targets:

| Priority | First response target |
|---|---|
| Critical | 15 minutes |
| High | 1 hour |
| Medium | 4 hours |
| Low | 24 hours |

These are configurable demonstration values.

When a ticket is created:

1. The backend identifies its priority.
2. The applicable SLA duration is retrieved.
3. The response deadline is calculated.
4. The deadline is stored in MongoDB.
5. The system checks whether the first response has been submitted.
6. Overdue tickets are identified and highlighted.

SLA tracking should distinguish between:

- First response deadline.
- Resolution target.
- First response achieved.
- SLA breached.

The initial implementation will use calendar-time deadlines rather than business-hours calendars.

## 4.7 Ticket Communication

Each ticket will maintain a communication history.

Features:
- Customer comments.
- Agent responses.
- Internal agent notes.
- Timestamped messages.
- Activity history.

Internal notes must only be visible to authorized staff and must never be exposed to customers.

## 4.8 Ticket Status Management

Ticket lifecycle:

- Open
- Assigned
- In Progress
- Waiting for Customer
- Resolved
- Closed

Status changes should follow defined transition rules.

For example:

Open → Assigned → In Progress → Resolved → Closed

A resolved ticket may be reopened according to the application's reopening policy.

Every status change should be recorded in the activity history.

## 4.9 Analytics Dashboard

Administrators will have access to a centralized analytics dashboard.

Key metrics:

- Total tickets.
- Open tickets.
- In-progress tickets.
- Resolved tickets.
- Overdue tickets.
- Average first response time.
- Average resolution time.
- Tickets by category.
- Tickets by priority.
- Agent workload.

Agents will have a separate dashboard displaying their personal workload and resolution statistics.

---

# 5. Application Workflows

## 5.1 Customer Workflow

1. Customer registers or logs in.
2. Customer navigates to the dashboard.
3. Customer selects Create Ticket.
4. Customer enters issue details.
5. System recommends a category and priority.
6. Customer submits the ticket.
7. Backend creates the ticket and calculates its SLA deadline.
8. Assignment logic recommends an agent.
9. Customer tracks ticket progress.
10. Customer communicates with the assigned agent.
11. Customer receives the resolution.

## 5.2 Agent Workflow

1. Agent logs in.
2. Agent opens the assigned tickets dashboard.
3. Agent selects a ticket.
4. Agent reviews the complaint and priority.
5. Agent updates the ticket status.
6. Agent communicates with the customer.
7. Agent resolves the issue.
8. System records the resolution time and activity history.

## 5.3 Administrator Workflow

1. Administrator logs in.
2. Administrator opens the management dashboard.
3. Administrator reviews incoming tickets.
4. Administrator checks suggested categories and priorities.
5. Administrator reviews recommended agent assignments.
6. Administrator assigns or reassigns tickets.
7. Administrator monitors SLA compliance.
8. Administrator reviews analytics and agent performance.

---

# 6. System Architecture

The application follows a client-server architecture.

## 6.1 Frontend Architecture

Technology: React.js

Responsibilities:
- User interface rendering.
- Authentication state management.
- Dashboard rendering.
- Ticket creation and management.
- API communication.
- Form validation.
- Protected routing.

Suggested frontend structure:

```
client/
- src/
  - components/
  - pages/
  - layouts/
  - hooks/
  - context/
  - services/
  - utils/
  - routes/
  - assets/
```

## 6.2 Backend Architecture

Technology: Node.js and Express.js

Responsibilities:
- Authentication.
- Authorization.
- Ticket management.
- Intelligent classification.
- Agent assignment.
- SLA calculation.
- Database operations.
- API validation.
- Error handling.

Suggested backend structure:

```
server/
- src/
  - config/
  - controllers/
  - models/
  - routes/
  - middleware/
  - services/
  - utils/
  - validators/
  - tests/
  - app.js
  - server.js
```

The backend should follow separation of concerns:

- Routes define API endpoints.
- Controllers handle HTTP requests and responses.
- Services contain business logic.
- Models define MongoDB schemas.
- Middleware handles authentication, authorization and errors.
- Validators validate incoming requests.

## 6.3 Database Architecture

Technology: MongoDB and Mongoose.

The initial database will contain the following collections:

1. Users
2. Tickets
3. Comments
4. ActivityLogs
5. SLAConfigurations

---

# 7. Database Schema Design

## 7.1 Users Collection

Fields:

- _id
- name
- email
- password
- role
- supportedCategories
- availabilityStatus
- isActive
- createdAt
- updatedAt

Role values:

CUSTOMER, AGENT, ADMIN.

The supportedCategories and availabilityStatus fields are primarily relevant to support agents.

## 7.2 Tickets Collection

Fields:

- _id
- ticketId
- title
- description
- category
- suggestedCategory
- priority
- suggestedPriority
- status
- customerId
- assignedAgentId
- firstResponseAt
- firstResponseDeadline
- resolutionDeadline
- resolvedAt
- createdAt
- updatedAt

References:

- customerId references Users.
- assignedAgentId references Users.

## 7.3 Comments Collection

Fields:

- _id
- ticketId
- authorId
- message
- visibility
- createdAt

Visibility values:

PUBLIC, INTERNAL.

INTERNAL comments are restricted to administrators and authorized support agents.

## 7.4 ActivityLogs Collection

Fields:

- _id
- ticketId
- performedBy
- action
- previousValue
- newValue
- description
- createdAt

Examples:

- Ticket created.
- Priority updated.
- Agent assigned.
- Status changed.
- Ticket resolved.

## 7.5 SLAConfigurations Collection

Fields:

- _id
- priority
- firstResponseMinutes
- resolutionMinutes
- isActive
- updatedAt

This allows administrators to modify SLA targets without changing application code.

---

# 8. REST API Design

Base URL:

/api/v1

## 8.1 Authentication APIs

POST /auth/register

POST /auth/login

GET /auth/me

POST /auth/logout

## 8.2 Ticket APIs

POST /tickets

GET /tickets

GET /tickets/:id

PATCH /tickets/:id

DELETE /tickets/:id

GET /tickets/:id/activity

The backend must enforce ownership and role restrictions on every endpoint.

## 8.3 Agent APIs

GET /agents

GET /agents/me/tickets

GET /agents/:id/workload

PATCH /agents/:id/availability

## 8.4 Assignment APIs

POST /tickets/:id/assign

POST /tickets/:id/recommend-assignment

The assignment recommendation endpoint can return a suggested agent without changing the ticket assignment.

## 8.5 Comment APIs

POST /tickets/:id/comments

GET /tickets/:id/comments

Internal notes must be protected by backend authorization.

## 8.6 Analytics APIs

GET /analytics/overview

GET /analytics/tickets-by-category

GET /analytics/tickets-by-priority

GET /analytics/agent-performance

GET /analytics/sla-performance

All analytics endpoints must return data appropriate to the requesting user's role.

---

# 9. Intelligent Processing Architecture

The intelligent processing module is one of the main differentiating components of ResolveIQ.

It will initially consist of three independent services.

## 9.1 Classification Service

Input: Ticket title and description.

Processing:
1. Normalize the text.
2. Identify category-related keywords.
3. Match keywords against predefined category rules.
4. Calculate a classification score.
5. Return the suggested category and confidence.

Output:
- Suggested category.
- Confidence score.
- Matched rules.

If no reliable match exists, the system should suggest General Enquiries or request manual classification.

## 9.2 Priority Recommendation Service

Input:
- Ticket description.
- Ticket category.
- Identified urgency indicators.

Processing:
1. Identify critical keywords.
2. Evaluate issue severity.
3. Apply category-specific rules.
4. Generate a priority recommendation.

Output:
- Suggested priority.
- Reason for recommendation.
- Matched conditions.

## 9.3 Agent Assignment Service

Input:
- Ticket category.
- Available agents.
- Agent expertise.
- Active ticket workload.

Processing:
1. Retrieve eligible active agents.
2. Filter agents by supported categories.
3. Calculate their active workload.
4. Select a suitable agent using a deterministic scoring strategy.
5. Return the recommended agent.

Example scoring:

Agent score = Expertise match score - Workload penalty

The system should use a deterministic tie-breaking rule so assignment recommendations remain predictable.

If no suitable agent is available, the ticket remains unassigned and is flagged for administrator attention.

---

# 10. Frontend Pages and Navigation

## Public Pages
- Login
- Registration

## Customer Pages
- Customer Dashboard
- Create Ticket
- My Tickets
- Ticket Details
- Profile

## Agent Pages
- Agent Dashboard
- Assigned Tickets
- Ticket Details
- Internal Notes
- Workload Overview

## Administrator Pages
- Admin Dashboard
- All Tickets
- Agent Management
- Customer Management
- Ticket Assignment
- SLA Configuration
- Analytics

The frontend should use reusable components for:
- Sidebar.
- Navbar.
- Stat cards.
- Ticket tables.
- Priority badges.
- Status badges.
- Search and filter controls.
- Confirmation dialogs.
- Forms.
- Loading states.
- Error states.

---

# 11. Security and Validation

Security must be enforced at the backend, not just through frontend route restrictions.

Required measures:

1. Hash passwords using bcrypt.
2. Authenticate requests using JWT.
3. Validate all request payloads.
4. Implement role-based authorization.
5. Enforce ticket ownership.
6. Restrict internal comments.
7. Prevent unauthorized ticket reassignment.
8. Use environment variables for secrets.
9. Apply rate limiting to authentication endpoints.
10. Configure CORS appropriately.
11. Avoid exposing password hashes or sensitive user data.
12. Use secure error responses without leaking stack traces.

Input validation should cover:

- Valid email addresses.
- Password length and complexity.
- Required ticket fields.
- Allowed priority values.
- Allowed status transitions.
- Valid MongoDB identifiers.
- Comment length.
- User role restrictions.

---

# 12. Testing Strategy

Testing is essential to demonstrate that the application is functional and reliable.

## 12.1 Authentication Testing

- Valid registration.
- Duplicate email registration.
- Invalid login credentials.
- Missing authentication token.
- Expired token.
- Unauthorized role access.

## 12.2 Ticket Testing

- Successful ticket creation.
- Empty ticket title.
- Invalid priority.
- Customer accessing another customer's ticket.
- Agent updating an unassigned ticket.
- Unauthorized ticket deletion.
- Invalid status transition.

## 12.3 Intelligent Processing Testing

- Payment-related complaint classification.
- Technical issue classification.
- Unknown complaint handling.
- Critical priority recommendation.
- Agent recommendation based on expertise.
- Agent recommendation based on workload.
- No eligible agent available.

## 12.4 SLA Testing

- Correct deadline calculation.
- First response recorded.
- SLA breach detection.
- Resolved ticket excluded from active overdue counts.
- Priority change updates applicable deadlines according to the defined policy.

## 12.5 Integration Testing

Verify the complete workflow:

Customer registration → Login → Create ticket → Classification → Priority recommendation → Agent assignment → Agent response → Resolution → Analytics update.

Suggested tools:
- Postman for API testing.
- Jest and Supertest for backend testing.
- React Testing Library for important frontend components.

---

# 13. Code0 AI Development Documentation

Code0 must be used during the development process as required by the assessment.

The following five activities will be documented.

## Activity 1: Backend Architecture

Use Code0 to assist with designing the Express.js project structure.

Independent verification:
- Check separation of concerns.
- Verify imports and module dependencies.
- Ensure environment variables are handled correctly.

## Activity 2: Database Schema Development

Use Code0 to assist with designing Mongoose models.

Independent verification:
- Validate field types.
- Verify references.
- Check required fields and indexes.
- Test database operations.

## Activity 3: API Development

Use Code0 to assist with implementing ticket CRUD and authentication APIs.

Independent verification:
- Test API requests using Postman.
- Validate responses.
- Test invalid payloads.
- Verify authorization.

## Activity 4: Intelligent Assignment Logic

Use Code0 to assist with developing the ticket classification and agent assignment services.

Independent verification:
- Test different complaint descriptions.
- Verify category recommendations.
- Test workload balancing.
- Check cases where no agent is available.

## Activity 5: Debugging and Testing

Use Code0 to investigate errors and improve implementation quality.

Independent verification:
- Reproduce reported errors.
- Run relevant tests.
- Verify fixes.
- Check for regressions.

For each activity, maintain an accurate record of the actual prompts, suggestions, changes and verification performed. Do not fabricate AI interactions or claim that untested code was verified.

---

# 14. Development Timeline

The project will be developed within the 72-hour assessment deadline.

## Phase 1: Planning and Setup (Hours 0–6)

- Finalize requirements.
- Design application architecture.
- Create GitHub repository.
- Initialize React and Express applications.
- Configure MongoDB.
- Configure Code0.

## Phase 2: Backend Development (Hours 6–20)

- Create Mongoose models.
- Implement authentication.
- Develop ticket APIs.
- Implement middleware.
- Add validation and error handling.

## Phase 3: Core Frontend (Hours 20–34)

- Build login and registration pages.
- Develop dashboards.
- Implement ticket creation.
- Build ticket listing and detail pages.
- Integrate APIs.

## Phase 4: Intelligent Features (Hours 34–46)

- Ticket categorization.
- Priority recommendation.
- Agent assignment.
- SLA calculation and monitoring.

## Phase 5: Testing and Refinement (Hours 46–58)

- API testing.
- Frontend testing.
- Role-based access testing.
- Bug fixing.
- Database validation.

## Phase 6: Documentation and Deployment (Hours 58–68)

- Write README.
- Document architecture.
- Document Code0 usage.
- Capture screenshots.
- Deploy frontend and backend.

## Phase 7: Final Verification (Hours 68–72)

- Verify deployment.
- Test complete workflows.
- Check repository contents.
- Review environment configuration.
- Prepare final submission.

---

# 15. Deployment Strategy

Suggested deployment options:

Frontend: Vercel

Backend: Render

Database: MongoDB Atlas

Repository: GitHub

Environment variables:

Backend:
- PORT
- MONGODB_URI
- JWT_SECRET
- CLIENT_URL
- NODE_ENV

Frontend:
- VITE_API_URL

Secrets must never be committed to GitHub.

---

# 16. Expected Deliverables

At the end of development, the project should include:

1. A functional MERN application.
2. Customer, agent and administrator dashboards.
3. Secure authentication and role-based authorization.
4. Ticket management functionality.
5. Intelligent ticket categorization.
6. Priority recommendation.
7. Agent assignment recommendations.
8. SLA monitoring.
9. Analytics dashboard.
10. Tested backend APIs.
11. Public GitHub repository.
12. Comprehensive README.
13. Screenshots or demonstration video.
14. Code0 usage documentation.
15. Deployment links.

---

# 17. Future Enhancements

The following features are outside the initial assessment scope but can be considered later:

- LLM-based ticket classification.
- Email notifications.
- Real-time communication using Socket.IO.
- File attachments.
- Business-hours SLA calendars.
- Advanced agent performance analytics.
- Customer satisfaction ratings.
- Knowledge base and suggested solutions.
- Multi-tenant organization support.

---

# 18. Success Criteria

The project will be considered successful when:

1. Customers can securely create and track tickets.
2. Agents can manage their assigned tickets.
3. Administrators can manage users and tickets.
4. Ticket classification and priority recommendations work correctly.
5. Agent assignment recommendations follow the defined algorithm.
6. SLA deadlines are calculated and monitored correctly.
7. Unauthorized access is prevented.
8. Core workflows pass testing.
9. The application is accessible through a deployment link.
10. The developer can explain and justify the implementation decisions.

---

# Conclusion

ResolveIQ aims to demonstrate the practical application of full-stack development, backend engineering, database design, business logic and software testing.

Rather than building a simple ticket CRUD application, the project focuses on addressing real customer support challenges through structured workflows and explainable automation.

The implementation will prioritize reliability, maintainability, security and clear documentation while using Code0 as an AI-assisted development tool.

**The primary goal is not simply to build a working application, but to demonstrate the ability to understand a problem, design an appropriate solution, implement it independently and validate its correctness.**
