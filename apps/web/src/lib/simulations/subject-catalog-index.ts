/**
 * Compact index of all 48 approved technical subjects and 271 topics
 * powering the /visualize "By Subject" browser without extra API waterfalls.
 */

import type { SimulatorId } from "./registry.ts";

export interface VisualizerTopicEntry {
  slug: string;
  unitNumber: number;
  title: string;
  simulatorId: SimulatorId;
}

export interface VisualizerSubjectEntry {
  code: string;
  slug: string;
  title: string;
  semester: number;
  topics: readonly VisualizerTopicEntry[];
}

export const VISUALIZER_SUBJECT_INDEX: readonly VisualizerSubjectEntry[] = [
  {
    code: "CSEG1027",
    slug: "cseg1027-problem-solving",
    title: "Problem Solving",
    semester: 1,
    topics: [
      {
        slug: "cseg1027-u1",
        unitNumber: 1,
        title: "Unit 1: Thinking on a Problem & Theoretical Frameworks",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1027-u2",
        unitNumber: 2,
        title: "Unit 2: Investigating Problems, Heuristics & Tactics",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1027-u3",
        unitNumber: 3,
        title:
          "Unit 3: Crossover Tactics — Graphs, Complex Numbers, Generating Functions & Algebra",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1027-u4",
        unitNumber: 4,
        title: "Unit 4: Combinatorics, Number Theory & Algorithmic Puzzles",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG1041",
    slug: "cseg1041-programming-in-c",
    title: "Programming in C",
    semester: 1,
    topics: [
      {
        slug: "cseg1041-u1",
        unitNumber: 1,
        title: "Introduction to Computing",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1041-u2",
        unitNumber: 2,
        title: "C Programming Fundamentals",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1041-u3",
        unitNumber: 3,
        title: "Array and Function",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1041-u4",
        unitNumber: 4,
        title: "Structures and Pointers",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1041-u5",
        unitNumber: 5,
        title: "File handling, Memory management",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1041-u6",
        unitNumber: 6,
        title: "Preprocessor, Macro, Static and Shared Library",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG1126",
    slug: "cseg1126-linux-lab",
    title: "Linux Lab",
    semester: 1,
    topics: [
      {
        slug: "cseg1126-u1",
        unitNumber: 1,
        title: "Linux Foundations, UNIX Philosophy & Vi Editor",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1126-u2",
        unitNumber: 2,
        title: "File Manipulation, Archiving, Search & File Transfer",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1126-u3",
        unitNumber: 3,
        title: "BASH Shell Scripting, Control Flow, Regex & Debugging",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1126-u4",
        unitNumber: 4,
        title:
          "Processes, Signals, System Administration & Rule-Based Automation",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "MATH1059",
    slug: "math1059-advanced-engineering-mathematics-1",
    title: "Advanced Engineering Mathematics - 1",
    semester: 1,
    topics: [
      {
        slug: "math1059-u0",
        unitNumber: 0,
        title: "Motivation",
        simulatorId: "math-plots",
      },
      {
        slug: "math1059-u1",
        unitNumber: 1,
        title: "Differential Calculus",
        simulatorId: "math-plots",
      },
      {
        slug: "math1059-u2",
        unitNumber: 2,
        title: "Integral Calculus",
        simulatorId: "math-plots",
      },
      {
        slug: "math1059-u3",
        unitNumber: 3,
        title: "Vector Algebra and Calculus",
        simulatorId: "math-plots",
      },
      {
        slug: "math1059-u4",
        unitNumber: 4,
        title: "Linear Differential Equations with Visualizations",
        simulatorId: "math-plots",
      },
      {
        slug: "math1059-u5",
        unitNumber: 5,
        title: "Non-Linear Differential Equations with Visualizations",
        simulatorId: "math-plots",
      },
    ],
  },
  {
    code: "PHYS1036",
    slug: "phys1036-physics-for-computer-engineers",
    title: "Physics for Computer Engineers",
    semester: 1,
    topics: [
      {
        slug: "phys1036-u1",
        unitNumber: 1,
        title: "Lasers & Fibre Optics",
        simulatorId: "concept-flow",
      },
      {
        slug: "phys1036-u2",
        unitNumber: 2,
        title: "Electro-Magnetics",
        simulatorId: "concept-flow",
      },
      {
        slug: "phys1036-u3",
        unitNumber: 3,
        title: "Quantum Mechanics",
        simulatorId: "concept-flow",
      },
      {
        slug: "phys1036-u4",
        unitNumber: 4,
        title: "Semiconductor Physics",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSAI2018",
    slug: "csai2018-elements-of-aiml",
    title: "Elements of AIML",
    semester: 2,
    topics: [
      {
        slug: "csai2018-u1",
        unitNumber: 1,
        title: "Introduction to Artificial Intelligence & Intelligent Agents",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2018-u2",
        unitNumber: 2,
        title:
          "Logic for AI: Propositional, Predicate, Resolution & Unification",
        simulatorId: "automata-compiler",
      },
      {
        slug: "csai2018-u3",
        unitNumber: 3,
        title:
          "Introduction to Machine Learning, Validation & Dimensionality Reduction",
        simulatorId: "math-plots",
      },
      {
        slug: "csai2018-u4",
        unitNumber: 4,
        title: "Types of Machine Learning",
        simulatorId: "neural-net",
      },
      {
        slug: "csai2018-u5",
        unitNumber: 5,
        title: "Applications of AI and Machine Learning",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG1021",
    slug: "cseg1021-python-programming",
    title: "Python Programming",
    semester: 2,
    topics: [
      {
        slug: "cseg1021-u1",
        unitNumber: 1,
        title: "Introduction to Python",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1021-u2",
        unitNumber: 2,
        title: "Collections and Functions",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1021-u3",
        unitNumber: 3,
        title: "File and Exception Handling",
        simulatorId: "oop-runtime",
      },
      {
        slug: "cseg1021-u4",
        unitNumber: 4,
        title: "GUI Programming and data connectivity",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1021-u5",
        unitNumber: 5,
        title: "Class and Objects in Python",
        simulatorId: "oop-runtime",
      },
      {
        slug: "cseg1021-u6",
        unitNumber: 6,
        title: "Data Analysis and Visualization",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG1043",
    slug: "cseg1043-data-structures-and-algorithms",
    title: "Data Structures and Algorithms",
    semester: 2,
    topics: [
      {
        slug: "cseg1043-u1",
        unitNumber: 1,
        title: "INTRODUCTION",
        simulatorId: "binary-search",
      },
      {
        slug: "cseg1043-u2",
        unitNumber: 2,
        title: "LINKED LIST",
        simulatorId: "array-pointer",
      },
      {
        slug: "cseg1043-u3",
        unitNumber: 3,
        title: "STACK & QUEUE",
        simulatorId: "stack",
      },
      {
        slug: "cseg1043-u4",
        unitNumber: 4,
        title: "TREE",
        simulatorId: "tree-backtracking",
      },
      {
        slug: "cseg1043-u5",
        unitNumber: 5,
        title: "HASH TABLE & GRAPH",
        simulatorId: "graph-algorithms",
      },
      {
        slug: "cseg1043-u6",
        unitNumber: 6,
        title: "SORTING & SEARCHING",
        simulatorId: "sorting",
      },
    ],
  },
  {
    code: "ECEG1012",
    slug: "eceg1012-digital-electronics",
    title: "Digital Electronics",
    semester: 2,
    topics: [
      {
        slug: "eceg1012-u1",
        unitNumber: 1,
        title: "Fundamentals of Digital Systems & Logic Families",
        simulatorId: "logic-gates",
      },
      {
        slug: "eceg1012-u2",
        unitNumber: 2,
        title: "Combinational Digital Circuits",
        simulatorId: "logic-gates",
      },
      {
        slug: "eceg1012-u3",
        unitNumber: 3,
        title: "Sequential Circuits and Systems",
        simulatorId: "logic-gates",
      },
      {
        slug: "eceg1012-u4",
        unitNumber: 4,
        title: "A/D and D/A Converters",
        simulatorId: "math-plots",
      },
      {
        slug: "eceg1012-u5",
        unitNumber: 5,
        title: "Introduction to Microprocessors (8085 & 8086)",
        simulatorId: "architecture-pipeline",
      },
    ],
  },
  {
    code: "MATH1065",
    slug: "math1065-advanced-engineering-mathematics-2",
    title: "Advanced Engineering Mathematics - 2",
    semester: 2,
    topics: [
      {
        slug: "math1065-u0",
        unitNumber: 0,
        title: "Motivation",
        simulatorId: "math-plots",
      },
      {
        slug: "math1065-u1",
        unitNumber: 1,
        title: "Numerical Methods and Optimization",
        simulatorId: "math-plots",
      },
      {
        slug: "math1065-u2",
        unitNumber: 2,
        title: "Infinite Series and Introduction to Complex Analysis",
        simulatorId: "math-plots",
      },
      {
        slug: "math1065-u3",
        unitNumber: 3,
        title: "Introduction to Special Functions",
        simulatorId: "math-plots",
      },
      {
        slug: "math1065-u4",
        unitNumber: 4,
        title: "Integral Transforms",
        simulatorId: "math-plots",
      },
      {
        slug: "math1065-u5",
        unitNumber: 5,
        title: "Introduction to PDEs and Applications",
        simulatorId: "math-plots",
      },
    ],
  },
  {
    code: "CSEG1032",
    slug: "cseg1032-computer-organization-and-architecture",
    title: "Computer Organization and Architecture",
    semester: 3,
    topics: [
      {
        slug: "cseg1032-u1",
        unitNumber: 1,
        title: "Digital Computers",
        simulatorId: "logic-gates",
      },
      {
        slug: "cseg1032-u2",
        unitNumber: 2,
        title: "Basic Computer Organization and Design",
        simulatorId: "logic-gates",
      },
      {
        slug: "cseg1032-u3",
        unitNumber: 3,
        title: "Control Unit Organization",
        simulatorId: "logic-gates",
      },
      {
        slug: "cseg1032-u4",
        unitNumber: 4,
        title: "Memory Organization",
        simulatorId: "architecture-pipeline",
      },
      {
        slug: "cseg1032-u5",
        unitNumber: 5,
        title: "Input Output Organization",
        simulatorId: "architecture-pipeline",
      },
      {
        slug: "cseg1032-u6",
        unitNumber: 6,
        title: "Pipelining",
        simulatorId: "architecture-pipeline",
      },
    ],
  },
  {
    code: "CSEG2060",
    slug: "cseg2060-operating-systems",
    title: "Operating Systems",
    semester: 3,
    topics: [
      {
        slug: "cseg2060-u1",
        unitNumber: 1,
        title: "Introduction to Operating System",
        simulatorId: "architecture-pipeline",
      },
      {
        slug: "cseg2060-u2",
        unitNumber: 2,
        title: "Process and Thread Management",
        simulatorId: "cpu-scheduling",
      },
      {
        slug: "cseg2060-u3",
        unitNumber: 3,
        title: "Inter Process Communication and Synchronization",
        simulatorId: "os-concurrency",
      },
      {
        slug: "cseg2060-u4",
        unitNumber: 4,
        title: "Deadlock Handling",
        simulatorId: "os-concurrency",
      },
      {
        slug: "cseg2060-u5",
        unitNumber: 5,
        title: "Memory Management",
        simulatorId: "architecture-pipeline",
      },
      {
        slug: "cseg2060-u6",
        unitNumber: 6,
        title: "Storage Management",
        simulatorId: "architecture-pipeline",
      },
    ],
  },
  {
    code: "CSEG2080",
    slug: "cseg2080-data-communication-and-networks",
    title: "Data Communication and Networks",
    semester: 3,
    topics: [
      {
        slug: "cseg2080-u1",
        unitNumber: 1,
        title: "Basic of Computer Networking and Technologies",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2080-u2",
        unitNumber: 2,
        title: "Data Link Layer - Part 1",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2080-u3",
        unitNumber: 3,
        title: "Data Link Layer - Part 2",
        simulatorId: "networking",
      },
      {
        slug: "cseg2080-u4",
        unitNumber: 4,
        title: "Network Layer",
        simulatorId: "networking",
      },
      {
        slug: "cseg2080-u5",
        unitNumber: 5,
        title: "Transport Layer",
        simulatorId: "networking",
      },
    ],
  },
  {
    code: "CSEG3053",
    slug: "cseg3053-design-and-analysis-of-algorithms",
    title: "Design and Analysis of Algorithms",
    semester: 3,
    topics: [
      {
        slug: "cseg3053-u1",
        unitNumber: 1,
        title: "Introduction to Algorithms & Recurrence Analysis",
        simulatorId: "binary-search",
      },
      {
        slug: "cseg3053-u2",
        unitNumber: 2,
        title: "Divide and Conquer",
        simulatorId: "sorting",
      },
      {
        slug: "cseg3053-u3",
        unitNumber: 3,
        title: "Greedy Method",
        simulatorId: "graph-algorithms",
      },
      {
        slug: "cseg3053-u4",
        unitNumber: 4,
        title: "Dynamic Programming",
        simulatorId: "dynamic-programming",
      },
      {
        slug: "cseg3053-u5",
        unitNumber: 5,
        title: "Backtracking and Branch & Bound",
        simulatorId: "tree-backtracking",
      },
      {
        slug: "cseg3053-u6",
        unitNumber: 6,
        title: "Maximum Flow, String Matching & NP-Completeness",
        simulatorId: "automata-compiler",
      },
    ],
  },
  {
    code: "CSEG1044",
    slug: "cseg1044-object-oriented-programming",
    title: "Object Oriented Programming",
    semester: 4,
    topics: [
      {
        slug: "cseg1044-u1",
        unitNumber: 1,
        title: "Introduction to OOPs",
        simulatorId: "oop-runtime",
      },
      {
        slug: "cseg1044-u2",
        unitNumber: 2,
        title: "Classes, Inheritance, Packages and Interfaces",
        simulatorId: "oop-runtime",
      },
      {
        slug: "cseg1044-u3",
        unitNumber: 3,
        title: "Nested Classes, Exceptions, Multithreading & IO Streams",
        simulatorId: "oop-runtime",
      },
      {
        slug: "cseg1044-u4",
        unitNumber: 4,
        title: "Generics, Lambdas, GUI Swing & Database Connectivity",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg1044-u5",
        unitNumber: 5,
        title: "Collections and Wrapper Class",
        simulatorId: "stack",
      },
      {
        slug: "cseg1044-u6",
        unitNumber: 6,
        title: "Capstone Project",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG2006",
    slug: "cseg2006-discrete-mathematical-structures",
    title: "Discrete Mathematical Structures",
    semester: 4,
    topics: [
      {
        slug: "cseg2006-u1",
        unitNumber: 1,
        title: "Motivation",
        simulatorId: "automata-compiler",
      },
      {
        slug: "cseg2006-u2",
        unitNumber: 2,
        title: "Mathematical Logic",
        simulatorId: "automata-compiler",
      },
      {
        slug: "cseg2006-u3",
        unitNumber: 3,
        title: "Relations",
        simulatorId: "graph-algorithms",
      },
      {
        slug: "cseg2006-u4",
        unitNumber: 4,
        title: "Number Theory",
        simulatorId: "crypto-security",
      },
      {
        slug: "cseg2006-u5",
        unitNumber: 5,
        title: "Induction and Basic Counting Principles",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg2006-u6",
        unitNumber: 6,
        title: "Graph Theory",
        simulatorId: "graph-algorithms",
      },
      {
        slug: "cseg2006-u7",
        unitNumber: 7,
        title: "Network Science",
        simulatorId: "graph-algorithms",
      },
    ],
  },
  {
    code: "CSEG2072",
    slug: "cseg2072-database-management-systems",
    title: "Database Management Systems",
    semester: 4,
    topics: [
      {
        slug: "cseg2072-u1",
        unitNumber: 1,
        title: "Introduction to Databases",
        simulatorId: "database-relational",
      },
      {
        slug: "cseg2072-u2",
        unitNumber: 2,
        title: "Data Modelling",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2072-u3",
        unitNumber: 3,
        title: "Relational Database Design and Normalization",
        simulatorId: "database-relational",
      },
      {
        slug: "cseg2072-u4",
        unitNumber: 4,
        title: "DBMS Architecture, Query Processing and Optimization",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2072-u5",
        unitNumber: 5,
        title: "Disk Storage, File Structures, and Indexing",
        simulatorId: "database-relational",
      },
      {
        slug: "cseg2072-u6",
        unitNumber: 6,
        title: "Transaction Management, Concurrency Control and Recovery",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "MATH2059",
    slug: "math2059-linear-algebra",
    title: "Linear Algebra",
    semester: 4,
    topics: [
      {
        slug: "math2059-u1",
        unitNumber: 1,
        title: "Introduction to Linear Algebra",
        simulatorId: "math-plots",
      },
      {
        slug: "math2059-u2",
        unitNumber: 2,
        title: "Systems of Linear Equations",
        simulatorId: "math-plots",
      },
      {
        slug: "math2059-u3",
        unitNumber: 3,
        title: "Vector Spaces & Linear Transformations",
        simulatorId: "math-plots",
      },
      {
        slug: "math2059-u4",
        unitNumber: 4,
        title: "Eigenvalues and Eigenvectors",
        simulatorId: "math-plots",
      },
      {
        slug: "math2059-u5",
        unitNumber: 5,
        title: "Singular Value Decomposition (SVD)",
        simulatorId: "math-plots",
      },
      {
        slug: "math2059-u6",
        unitNumber: 6,
        title: "Applications of Linear Algebra",
        simulatorId: "math-plots",
      },
    ],
  },
  {
    code: "CSEG3002",
    slug: "cseg3002-object-oriented-analysis-and-design",
    title: "Object Oriented Analysis and Design",
    semester: 5,
    topics: [
      {
        slug: "cseg3002-u1",
        unitNumber: 1,
        title: "OOAD Basics, Unified Process & UML Overview",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3002-u2",
        unitNumber: 2,
        title: "Basic & Advanced Structural Modeling",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3002-u3",
        unitNumber: 3,
        title: "Basic Behavioral Modeling",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3002-u4",
        unitNumber: 4,
        title: "Advanced Behavioral Modeling",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3002-u5",
        unitNumber: 5,
        title: "Advanced Architectural Modeling",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG3040",
    slug: "cseg3040-cryptography-and-network-security",
    title: "Cryptography and Network Security",
    semester: 5,
    topics: [
      {
        slug: "cseg3040-u1",
        unitNumber: 1,
        title: "Introduction to Cryptography",
        simulatorId: "crypto-security",
      },
      {
        slug: "cseg3040-u2",
        unitNumber: 2,
        title: "Symmetric-Key Cryptography",
        simulatorId: "crypto-security",
      },
      {
        slug: "cseg3040-u3",
        unitNumber: 3,
        title: "Introduction to Number Theory and Public-Key",
        simulatorId: "crypto-security",
      },
      {
        slug: "cseg3040-u4",
        unitNumber: 4,
        title: "Cryptographic Hash Functions",
        simulatorId: "crypto-security",
      },
      {
        slug: "cseg3040-u5",
        unitNumber: 5,
        title: "Network Security",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG3055",
    slug: "cseg3055-formal-languages-and-automata-theory",
    title: "Formal Languages and Automata Theory",
    semester: 5,
    topics: [
      {
        slug: "cseg3055-u1",
        unitNumber: 1,
        title: "Finite Automata & Regular Languages",
        simulatorId: "automata-compiler",
      },
      {
        slug: "cseg3055-u2",
        unitNumber: 2,
        title: "Grammar’s Classification and Push Down Automata",
        simulatorId: "automata-compiler",
      },
      {
        slug: "cseg3055-u3",
        unitNumber: 3,
        title: "Turing Machine",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3055-u4",
        unitNumber: 4,
        title: "Decidability & Intractability",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG3056",
    slug: "cseg3056-probability-entropy-and-mc-simulation",
    title: "Probability, Entropy, and MC Simulation",
    semester: 5,
    topics: [
      {
        slug: "cseg3056-u0",
        unitNumber: 0,
        title: "Motivation",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u1",
        unitNumber: 1,
        title: "Probability",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u2",
        unitNumber: 2,
        title: "Discrete Random Variables",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u3",
        unitNumber: 3,
        title: "Continuous Random Variables",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u4",
        unitNumber: 4,
        title: "Jointly Distributed Random Variables",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u5",
        unitNumber: 5,
        title: "Monte-Carlo (MC) Simulation",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3056-u6",
        unitNumber: 6,
        title: "Information Theory and its Applications",
        simulatorId: "math-plots",
      },
    ],
  },
  {
    code: "CSEG2064",
    slug: "cseg2064-software-engineering",
    title: "Software Engineering",
    semester: 6,
    topics: [
      {
        slug: "cseg2064-u1",
        unitNumber: 1,
        title: "Introduction to Software Engineering",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2064-u2",
        unitNumber: 2,
        title: "Requirements Modelling and Design",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2064-u3",
        unitNumber: 3,
        title: "Software Reliability",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2064-u4",
        unitNumber: 4,
        title: "Software Testing, metrics and Quality Assurance",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg2064-u5",
        unitNumber: 5,
        title: "Software Quality and Risk Management",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG3015",
    slug: "cseg3015-compiler-design",
    title: "Compiler Design",
    semester: 6,
    topics: [
      {
        slug: "cseg3015-u1",
        unitNumber: 1,
        title: "Introduction",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3015-u2",
        unitNumber: 2,
        title: "Basic Parsing Techniques",
        simulatorId: "automata-compiler",
      },
      {
        slug: "cseg3015-u3",
        unitNumber: 3,
        title: "Syntax-Directed Translation",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3015-u4",
        unitNumber: 4,
        title: "Symbol Table",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg3015-u5",
        unitNumber: 5,
        title: "Introduction to Code Optimization",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG3057",
    slug: "cseg3057-statistics-and-data-analysis",
    title: "Statistics and Data Analysis",
    semester: 6,
    topics: [
      {
        slug: "cseg3057-u1",
        unitNumber: 1,
        title: "Data Collection, Cleaning, and Visualization",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3057-u2",
        unitNumber: 2,
        title: "Descriptive Statistics",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3057-u3",
        unitNumber: 3,
        title: "Inferential Statistics and Hypothesis Testing",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3057-u4",
        unitNumber: 4,
        title: "Regression and Predictive Modelling",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3057-u5",
        unitNumber: 5,
        title: "Multivariate and Advanced Data Analysis",
        simulatorId: "math-plots",
      },
      {
        slug: "cseg3057-u6",
        unitNumber: 6,
        title: "Time-Series Analysis",
        simulatorId: "math-plots",
      },
    ],
  },
  {
    code: "CSDS4004P",
    slug: "csds4004p-generative-artificial-intelligence",
    title: "Generative Artificial Intelligence",
    semester: 7,
    topics: [
      {
        slug: "csds4004p-u1",
        unitNumber: 1,
        title:
          "Foundations of Generative AI, Autoencoders, VAEs, and Cross-Modal Translation",
        simulatorId: "neural-net",
      },
      {
        slug: "csds4004p-u2",
        unitNumber: 2,
        title:
          "Sequence Tasks, GANs, Autoregressive Modeling, and Attention Mechanisms",
        simulatorId: "neural-net",
      },
      {
        slug: "csds4004p-u3",
        unitNumber: 3,
        title:
          "Transformers, Large Language Models, Prompt Engineering, and LangChain Orchestration",
        simulatorId: "concept-flow",
      },
      {
        slug: "csds4004p-u4",
        unitNumber: 4,
        title: "Explainability, Responsibility, Ethical AI, and DeepFakes",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG4042",
    slug: "cseg4042-distributed-systems",
    title: "Distributed Systems",
    semester: 7,
    topics: [
      {
        slug: "cseg4042-u1",
        unitNumber: 1,
        title: "Introduction, Execution Models, and Global State",
        simulatorId: "distributed-systems",
      },
      {
        slug: "cseg4042-u2",
        unitNumber: 2,
        title:
          "Logical Time, Vector Clocks, Message Ordering, and Chandy-Lamport Snapshots",
        simulatorId: "distributed-systems",
      },
      {
        slug: "cseg4042-u3",
        unitNumber: 3,
        title: "Distributed Mutual Exclusion and Deadlock Detection",
        simulatorId: "os-concurrency",
      },
      {
        slug: "cseg4042-u4",
        unitNumber: 4,
        title:
          "Consensus (Raft/Paxos, 2PC, FLP) and Checkpointing / Rollback Recovery",
        simulatorId: "distributed-systems",
      },
      {
        slug: "cseg4042-u5",
        unitNumber: 5,
        title:
          "Cloud Computing, Replication, Consistency Models, and CAP/PACELC",
        simulatorId: "distributed-systems",
      },
    ],
  },
  {
    code: "CSMC4009",
    slug: "csmc4009-mobile-computing",
    title: "Mobile Computing",
    semester: 7,
    topics: [
      {
        slug: "csmc4009-u1",
        unitNumber: 1,
        title:
          "Introduction to Mobile Computing, Multiplexing, Spread Spectrum, and MAC Protocols",
        simulatorId: "concept-flow",
      },
      {
        slug: "csmc4009-u2",
        unitNumber: 2,
        title:
          "Cellular Systems, GSM, GPRS, UMTS, Handover, and Cellular Security",
        simulatorId: "concept-flow",
      },
      {
        slug: "csmc4009-u3",
        unitNumber: 3,
        title:
          "Mobile Network Layer: Mobile IP, DHCP, MANET, and VANET Routing",
        simulatorId: "concept-flow",
      },
      {
        slug: "csmc4009-u4",
        unitNumber: 4,
        title:
          "Mobile Transport and Application Layer (Mobile TCP, WAP, and Resilient Design)",
        simulatorId: "concept-flow",
      },
      {
        slug: "csmc4009-u5",
        unitNumber: 5,
        title:
          "Mobile Platforms, Constraints, Offline-First Apps, M-Commerce, and Payment Security",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG4038",
    slug: "cseg4038-it-ethical-practices",
    title: "IT Ethical Practices",
    semester: 8,
    topics: [
      {
        slug: "cseg4038-u1",
        unitNumber: 1,
        title:
          "Introduction to IT Ethics, Frameworks, and Professional Dilemmas",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4038-u2",
        unitNumber: 2,
        title:
          "Ethical Considerations in Artificial Intelligence (AI) and Governance",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4038-u3",
        unitNumber: 3,
        title:
          "Ethical Issues in Cybersecurity, Vulnerability Disclosure, and Cyber Warfare",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4038-u4",
        unitNumber: 4,
        title:
          "Secure Coding Practices, Vulnerability Ethics, and Security Testing",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4038-u5",
        unitNumber: 5,
        title:
          "Intellectual Property Rights (IPR), Copyright, and Open-Source Licensing",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4038-u6",
        unitNumber: 6,
        title:
          "Ethical Issues in the Metaverse: Privacy, Identity, Avatars, and Virtual Economies",
        simulatorId: "concept-flow",
      },
    ],
  },
  // --- Sprint 10A Wave 1 Specialization Subjects ---
  {
    code: "CSAI2017P",
    slug: "csai2017p-applied-machine-learning",
    title: "Applied Machine Learning",
    semester: 3,
    topics: [
      {
        slug: "csai2017p-u1",
        unitNumber: 1,
        title: "Applied ML Foundations, Paradigms & Scientific Python Stack",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u2",
        unitNumber: 2,
        title: "Regression, Classification & Metric-Learning Loss Functions",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u3",
        unitNumber: 3,
        title: "First-Order & Adaptive Gradient Optimization Algorithms",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u4",
        unitNumber: 4,
        title: "Feature Engineering, Reduction, Validation & Imbalanced Data",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u5",
        unitNumber: 5,
        title: "Linear, Multiple, Logistic & Regularized Regression",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u6",
        unitNumber: 6,
        title: "Classical Classifiers, Ensembles, Neural Networks & Evaluation",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai2017p-u7",
        unitNumber: 7,
        title: "Hierarchical, Partitional & Density-Based Clustering",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSAI3027P",
    slug: "csai3027p-deep-learning",
    title: "Deep Learning",
    semester: 4,
    topics: [
      {
        slug: "csai3027p-u1",
        unitNumber: 1,
        title: "From McCulloch-Pitts Neurons to MLPs, Backprop & SVD",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3027p-u2",
        unitNumber: 2,
        title: "Tensor Algebra, Broadcasting, Shape Morphing & Autograd",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3027p-u3",
        unitNumber: 3,
        title:
          "Learning Rules, Regularization, Normalization & Convolutional Layers",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3027p-u4",
        unitNumber: 4,
        title:
          "Deep Vision Architectures: Classification, Detection & Segmentation",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3027p-u5",
        unitNumber: 5,
        title: "Sequence Models, Transformers & Deep Generative Modelling",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSAI3028P",
    slug: "csai3028p-pattern-and-visual-recognition",
    title: "Pattern and Visual Recognition",
    semester: 5,
    topics: [
      {
        slug: "csai3028p-u1",
        unitNumber: 1,
        title:
          "Digital Image Representation, Transforms & Matrix Decompositions",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3028p-u2",
        unitNumber: 2,
        title: "Optimal Feature Selection, Separability Criteria & Extraction",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3028p-u3",
        unitNumber: 3,
        title: "Machine Learning Approaches for Pattern Recognition",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3028p-u4",
        unitNumber: 4,
        title: "Hierarchical Visual Recognition, Saliency, Search & 3D Scenes",
        simulatorId: "concept-flow",
      },
      {
        slug: "csai3028p-u5",
        unitNumber: 5,
        title:
          "Classifier Evaluation, Density Estimation, Fuzzy Clustering & Benchmarks",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV2010P",
    slug: "csdv2010p-devops-fundamentals-and-scm",
    title: "DevOps Fundamentals and SCM",
    semester: 3,
    topics: [
      {
        slug: "csdv2010p-u1",
        unitNumber: 1,
        title:
          "DevOps Principles, Culture, Lifecycle, and Configuration Management",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv2010p-u2",
        unitNumber: 2,
        title:
          "Infrastructure as Code, CI Build Pipelines, and Release Management",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv2010p-u3",
        unitNumber: 3,
        title: "Telemetry, Log Aggregation, and Baseline Pipeline Security",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv2010p-u4",
        unitNumber: 4,
        title: "SCM Foundations and Essential Git Workflows",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv2010p-u5",
        unitNumber: 5,
        title:
          "Advanced Git Internals, Rewriting History, and Subversion (SVN)",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv2010p-u6",
        unitNumber: 6,
        title: "Evaluating SCM Systems and Integrating SCM into CI/CD",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV3023P",
    slug: "csdv3023p-container-orchestration-and-security",
    title: "Container Orchestration and Security",
    semester: 5,
    topics: [
      {
        slug: "csdv3023p-u1",
        unitNumber: 1,
        title: "From Virtualization to Modern Container Runtimes",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3023p-u2",
        unitNumber: 2,
        title: "Docker Architecture and Multi-Environment Delivery",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3023p-u3",
        unitNumber: 3,
        title: "Docker Images, Storage, Networking, and Kernel Internals",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3023p-u4",
        unitNumber: 4,
        title: "Kubernetes, Docker Swarm, and Cloud Container Orchestration",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3023p-u5",
        unitNumber: 5,
        title: "Container Threat Mitigation, Hardening, and Security Analysis",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV3024P",
    slug: "csdv3024p-devsecops-integrating-security-into-devops-practices",
    title: "DevSecOps: Integrating security into DevOps practices",
    semester: 4,
    topics: [
      {
        slug: "csdv3024p-u1",
        unitNumber: 1,
        title: "DevSecOps Foundations and Continuous Security",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3024p-u2",
        unitNumber: 2,
        title:
          "Web Application Defenses, Authentication, and Dependency Security",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3024p-u3",
        unitNumber: 3,
        title:
          "Supply-Chain Access Control, Artifact Signing, and Secrets Distribution",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3024p-u4",
        unitNumber: 4,
        title:
          "Risk Management, Threat Identification, and Rapid Risk Assessment",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv3024p-u5",
        unitNumber: 5,
        title:
          "Maturing DevOps Security: Continuous Testing, Audits, and Culture",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV4013P",
    slug: "csdv4013p-system-provisioning-and-monitoring",
    title: "System Provisioning and Monitoring",
    semester: 7,
    topics: [
      {
        slug: "csdv4013p-u1",
        unitNumber: 1,
        title: "Automated System, Server, and Network Provisioning",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u2",
        unitNumber: 2,
        title: "Monitoring Modes, Telemetry Signals, KPIs, and SLAs",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u3",
        unitNumber: 3,
        title: "Agent Models, Monitoring Stacks, and Full-Tier Coverage",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u4",
        unitNumber: 4,
        title: "Scalable Monitoring Architecture, Visualization, and Alerting",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u5",
        unitNumber: 5,
        title: "Bottleneck Analysis, Capacity Planning, and Load Balancing",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u6",
        unitNumber: 6,
        title: "SIEM, IDPS, Vulnerability Scanning, and Incident Forensics",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u7",
        unitNumber: 7,
        title: "APM, Distributed Tracing, Code Profiling, and DB Tuning",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u8",
        unitNumber: 8,
        title: "Cloud-Native Monitoring, Monitoring as Code, and Containers",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4013p-u9",
        unitNumber: 9,
        title: "AIOps, IoT/Edge, Serverless, and Predictive Observability",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV4014P",
    slug: "csdv4014p-cicd-pipeline-and-security",
    title: "CICD Pipeline and Security",
    semester: 6,
    topics: [
      {
        slug: "csdv4014p-u1",
        unitNumber: 1,
        title:
          "CI/CD Architecture, SDLC Alignment, and Pipeline Threat Surfaces",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4014p-u2",
        unitNumber: 2,
        title: "Branching Strategies and SCM-to-CI/CD Pipeline Integration",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4014p-u3",
        unitNumber: 3,
        title: "Secure Coding and Automated Security Analysis in CI/CD",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4014p-u4",
        unitNumber: 4,
        title: "Test Automation Pyramid and Continuous Quality Assurance",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4014p-u5",
        unitNumber: 5,
        title:
          "Progressive Deployment Strategies, IaC, and GitOps Orchestration",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4014p-u6",
        unitNumber: 6,
        title:
          "CI/CD Security Controls, Vulnerability Management, and Compliance Reporting",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSDV4016P",
    slug: "csdv4016p-containerization-and-devops",
    title: "Containerization and DevOps",
    semester: 5,
    topics: [
      {
        slug: "csdv4016p-u1",
        unitNumber: 1,
        title:
          "Containerization Foundations, Docker Architecture & Microservices",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4016p-u2",
        unitNumber: 2,
        title:
          "Docker Lifecycle, Images, Storage Mounts, Networking & GitHub Actions CI",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4016p-u3",
        unitNumber: 3,
        title:
          "Docker Swarm, Kubernetes Architecture, and Managed Orchestrators (ECS/EKS)",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4016p-u4",
        unitNumber: 4,
        title:
          "DevOps Philosophy, Lean/Kaizen Roots, IBM Paths & Resilience Loops",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4016p-u5",
        unitNumber: 5,
        title: "DevOps Teams, CI/CD Distinctions, Kanban, DevSecOps & SRE",
        simulatorId: "concept-flow",
      },
      {
        slug: "csdv4016p-u6",
        unitNumber: 6,
        title:
          "DevOps Toolchain: Git Platforms, Jenkins, Terraform, Ansible, Prometheus & ELK",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSEG4040P",
    slug: "cseg4040p-computational-linguistics-and-natural-language-processing",
    title: "Computational Linguistics and Natural Language Processing",
    semester: 6,
    topics: [
      {
        slug: "cseg4040p-u1",
        unitNumber: 1,
        title:
          "Linguistic Levels, Rule-Based NLP, Ambiguities & Classical Tasks",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4040p-u2",
        unitNumber: 2,
        title:
          "Corpora, Treebanks, Sequence Tagging, N-Grams & Statistical Parsing",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4040p-u3",
        unitNumber: 3,
        title: "Text Similarity, WSD, Smoothing, Recurrent & Transformer LMs",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4040p-u4",
        unitNumber: 4,
        title:
          "Rule-Based, Statistical & Neural Machine Translation and Dialogue",
        simulatorId: "concept-flow",
      },
      {
        slug: "cseg4040p-u5",
        unitNumber: 5,
        title:
          "Applied NLP Systems: Summarization, Sentiment, QA, IR & Multimodal",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSSF2015P",
    slug: "cssf2015p-information-technology-and-cyber-security",
    title: "Information Technology and Cyber Security",
    semester: 3,
    topics: [
      {
        slug: "cssf2015p-u1",
        unitNumber: 1,
        title: "Information Security Principles, Risk Management & Controls",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf2015p-u2",
        unitNumber: 2,
        title: "Cyber Crime Taxonomy, Threat Categories & Legal Frameworks",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf2015p-u3",
        unitNumber: 3,
        title: "Security Governance, Auditing, Compliance & Metrics",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf2015p-u4",
        unitNumber: 4,
        title: "Network Defenses, Cryptography & Data Privacy Foundations",
        simulatorId: "crypto-security",
      },
      {
        slug: "cssf2015p-u5",
        unitNumber: 5,
        title: "Physical Security Controls, Site Protection & Crisis Readiness",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSSF3030P",
    slug: "cssf3030p-ethical-hacking-penetration-testing",
    title: "Ethical Hacking & Penetration Testing",
    semester: 4,
    topics: [
      {
        slug: "cssf3030p-u1",
        unitNumber: 1,
        title:
          "Ethical Hacking Methodology, Authorization & Assessment Lifecycle",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3030p-u2",
        unitNumber: 2,
        title: "Isolated Security Lab Design, Virtualization & Safety Controls",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3030p-u3",
        unitNumber: 3,
        title: "VA vs. PT Fundamentals, Scoping & Remediation Reporting",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3030p-u4",
        unitNumber: 4,
        title: "VA/PT Tool Categories, Selection Criteria & Defensive Use",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3030p-u5",
        unitNumber: 5,
        title:
          "Discovery, Protocol Enumeration Risks & Hardening Countermeasures",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSSF3036",
    slug: "cssf3036-network-security-practices",
    title: "Network Security Practices",
    semester: 5,
    topics: [
      {
        slug: "cssf3036-u1",
        unitNumber: 1,
        title: "Network Security Goals, Challenges & Defense-in-Depth",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u2",
        unitNumber: 2,
        title: "OSI & TCP/IP Models, Network Devices & Zone Segmentation",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u3",
        unitNumber: 3,
        title:
          "Network Threat Landscape, DoS Resilience & Vulnerability Mitigation",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u4",
        unitNumber: 4,
        title:
          "Core Network Security Controls: Firewalls, IDS/IPS, VPN, NAC & TLS",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u5",
        unitNumber: 5,
        title: "Authentication Factors, Access Models & Wireless Security",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u6",
        unitNumber: 6,
        title: "Firewall Architectures, IDS/IPS Operations & Rule Governance",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u7",
        unitNumber: 7,
        title: "Virtual Private Networks and Secure Remote Access",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf3036-u8",
        unitNumber: 8,
        title: "Network Security Best Practices and Incident Response",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSSF4021P",
    slug: "cssf4021p-digital-forensics",
    title: "Digital Forensics",
    semester: 6,
    topics: [
      {
        slug: "cssf4021p-u1",
        unitNumber: 1,
        title: "Digital Forensics Lifecycle, Domains & Legal Foundations",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u2",
        unitNumber: 2,
        title:
          "Core Forensic Concepts: Hashing, Metadata, Carving & Evidence Handling",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u3",
        unitNumber: 3,
        title:
          "Storage Architecture, Partition Schemes & File System Forensics",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u4",
        unitNumber: 4,
        title: "Forensic Lab Design, Infrastructure, Security & Accreditation",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u5",
        unitNumber: 5,
        title: "Evidence Acquisition, Order of Volatility & Imaging Integrity",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u6",
        unitNumber: 6,
        title:
          "Multi-Artifact Forensic Analysis, Timeline & Link Reconstruction",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u7",
        unitNumber: 7,
        title: "Windows Artifact Analysis, Execution Evidence & Timelines",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u8",
        unitNumber: 8,
        title: "Web Browser Artifacts, Webmail Evidence & Spoofing Analysis",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u9",
        unitNumber: 9,
        title: "Email Headers, Authentication Validation & Spoofing Forensics",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4021p-u10",
        unitNumber: 10,
        title: "Anti-Forensics Awareness, Countermeasures & Forensic Reporting",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSSF4023P",
    slug: "cssf4023p-os-application-cloud-security",
    title: "OS, Application & Cloud Security",
    semester: 7,
    topics: [
      {
        slug: "cssf4023p-u1",
        unitNumber: 1,
        title:
          "Secure OS Administration, Patching, Monitoring & Troubleshooting",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4023p-u2",
        unitNumber: 2,
        title: "OSINT Methodology, Source Verification & Threat Intelligence",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4023p-u3",
        unitNumber: 3,
        title: "Database Hardening, Access Control, Encryption & Auditing",
        simulatorId: "crypto-security",
      },
      {
        slug: "cssf4023p-u4",
        unitNumber: 4,
        title: "Secure SDLC, Web/API Defenses & Application Security Controls",
        simulatorId: "concept-flow",
      },
      {
        slug: "cssf4023p-u5",
        unitNumber: 5,
        title: "Virtualization Hardening, Cloud Shared Responsibility & IAM",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSVT2011P",
    slug: "csvt2011p-cloud-computing-fundamentals",
    title: "Cloud Computing Fundamentals",
    semester: 3,
    topics: [
      {
        slug: "csvt2011p-u1",
        unitNumber: 1,
        title: "Foundations, Lifecycle, and Economics of Virtualization",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt2011p-u2",
        unitNumber: 2,
        title:
          "Hypervisors, Popek-Goldberg Theory, Storage & Desktop Virtualization",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt2011p-u3",
        unitNumber: 3,
        title:
          "Virtual Networks, SDN/NFV, Zero Trust & Application Containerization",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt2011p-u4",
        unitNumber: 4,
        title:
          "Distributed Paradigms, Cloud Characteristics, and Cloud Anatomy",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt2011p-u5",
        unitNumber: 5,
        title:
          "Service Models, Shared Responsibility & Cloud Deployment Strategies",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt2011p-u6",
        unitNumber: 6,
        title:
          "Workload Characterization, Cloud-Native Patterns & Edge-Fog Continuum",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSVT3032P",
    slug: "csvt3032p-cloud-computing-architecture-and-deployment-models",
    title: "Cloud Computing Architecture and Deployment Models",
    semester: 4,
    topics: [
      {
        slug: "csvt3032p-u1",
        unitNumber: 1,
        title: "Deep Architecture of IaaS, PaaS, and SaaS Ecosystems",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt3032p-u2",
        unitNumber: 2,
        title:
          "Public, Private, and Hybrid Deployment Engineering, SLAs & OpenStack",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt3032p-u3",
        unitNumber: 3,
        title: "NIST and IBM Cloud Computing Reference Architectures",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt3032p-u4",
        unitNumber: 4,
        title: "Fundamental and Advanced Cloud Architecture Patterns",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt3032p-u5",
        unitNumber: 5,
        title: "AWS Cloud Reference Architectures and Production Patterns",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSVT4022P",
    slug: "csvt4022p-cloud-application-development",
    title: "Cloud Application Development",
    semester: 6,
    topics: [
      {
        slug: "csvt4022p-u1",
        unitNumber: 1,
        title:
          "Cloud Application Requirements, Data-Intensive Computing & MapReduce Intro",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4022p-u2",
        unitNumber: 2,
        title:
          "Web Foundations, Task/Workflow Programming, NoSQL Internals & MapReduce",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4022p-u3",
        unitNumber: 3,
        title:
          "Cloud App Frameworks, Google App Engine, Azure, OpenShift & Cloud Foundry",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4022p-u4",
        unitNumber: 4,
        title:
          "AWS App Services, Messaging (SQS/SNS/RabbitMQ), CDNs & Puppet/Chef",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4022p-u5",
        unitNumber: 5,
        title:
          "RESTful Cloud APIs, Object Storage, Session Patterns & Real-World Case Studies",
        simulatorId: "concept-flow",
      },
    ],
  },
  {
    code: "CSVT4024P",
    slug: "csvt4024p-cloud-computing-security-and-management",
    title: "Cloud Computing Security and Management",
    semester: 7,
    topics: [
      {
        slug: "csvt4024p-u1",
        unitNumber: 1,
        title:
          "Cloud Security Foundations, Cryptography, Threat Modeling & CSA Governance",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4024p-u2",
        unitNumber: 2,
        title:
          "Data Center Physical Security, VM Escape Mitigation & OS Hardening",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4024p-u3",
        unitNumber: 3,
        title:
          "Cloud Data Classification, Encryption States, DLP & Multi-Cloud Governance",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4024p-u4",
        unitNumber: 4,
        title:
          "Cloud VPC Defense, Stateful/Stateless Controls, VPNs, DNS/BGP & DDoS",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4024p-u5",
        unitNumber: 5,
        title:
          "Cloud IAM: RBAC/ABAC, Federation, OAuth 2.0, OIDC, SAML & Policy Governance",
        simulatorId: "concept-flow",
      },
      {
        slug: "csvt4024p-u6",
        unitNumber: 6,
        title:
          "Cloud Application Security, OWASP Top 10, API Hardening & AppSec Testing",
        simulatorId: "concept-flow",
      },
    ],
  },
];
