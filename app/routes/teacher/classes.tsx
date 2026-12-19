import React, { useEffect, useState, useMemo, useRef } from "react";
import { useSearchParams, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { useAuth } from "../../context/AuthContext";
import {
  getClasses,
  createClass,
  updateClass,
  deleteClass,
  getClassStudents,
  addStudentToClass,
  updateStudentInClass,
  removeStudentFromClass,
  removeStudentsFromClass,
  searchRegisteredStudents,
  importStudentsFromCsvOrExcel,
  assignTeacherToClass,
  removeTeacherFromClass,
  getPendingClassRequests,
  reviewClassStudentRequest,
  getAllTeachers,
} from "../../lib/db";
import {
  exportClassStudentsToExcel,
  parseStudentFile,
  downloadStudentTemplateCsv,
  downloadStudentTemplateExcel,
} from "../../lib/exportExcel";
import type { ClassRoom, ClassStudent, UserProfile, StudentImportItem } from "../../lib/types";
import { formatDate, formatDobToPassword, generateStudentUsername } from "../../lib/utils";
import {
  Users,
  Plus,
  Copy,
  Check,
  School,
  Trash2,
  Edit2,
  Search,
  Download,
  ArrowLeft,
  UserPlus,
  Mail,
  UserCheck,
  AlertCircle,
  FileSpreadsheet,
  X,
  BookOpen,
  Calendar,
  Sparkles,
  Filter,
  CheckSquare,
  GraduationCap,
  Layers,
  Clock,
  UploadCloud,
  RefreshCw,
  Eye,
  EyeOff,
  Key,
} from "lucide-react";

export const SUBJECT_OPTIONS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Ngữ văn",
  "Tiếng Anh",
  "Lịch sử",
  "Địa lý",
  "GDCD",
  "Công nghệ",
  "Khoa học tự nhiên",
  "Lịch sử & Địa lý",
  "Khác",
];

export const GRADE_OPTIONS = [
  "Khối 12",
  "Khối 11",
  "Khối 10",
  "Khối 9",
  "Khối 8",
  "Khối 7",
  "Khối 6",
  "Khác",
];

export default function TeacherClassesPage() {
  const { userProfile } = useAuth();
  const [searchParams] = useSearchParams();
  const urlClassId = searchParams.get("classId");

  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [loading, setLoading] = useState(true);

  // Active view: null = Class list; ClassRoom = Class student detail
  const [activeClass, setActiveClass] = useState<ClassRoom | null>(null);

  // Modals for Class CRUD
  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [showEditClassModal, setShowEditClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRoom | null>(null);
  const [classNameInput, setClassNameInput] = useState("");
  const [classDescInput, setClassDescInput] = useState("");
  const [classSubjectInput, setClassSubjectInput] = useState("");
  const [classGradeInput, setClassGradeInput] = useState("");
  const [classTeacherIdInput, setClassTeacherIdInput] = useState("");
  const [classTeacherNameInput, setClassTeacherNameInput] = useState("");

  // Teacher assignment & co-teacher state
  const [allTeachers, setAllTeachers] = useState<
    { uid: string; name: string; email: string; subject?: string }[]
  >([]);
  const [showAssignTeacherModal, setShowAssignTeacherModal] = useState(false);
  const [teacherToAssignId, setTeacherToAssignId] = useState("");
  const [assigningTeacher, setAssigningTeacher] = useState(false);

  // Copy state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Students state for active class
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [filterEnrolledAdminClass, setFilterEnrolledAdminClass] = useState<string>("all");

  // Tab view in Active Class: "students" or "pending"
  const [activeClassTab, setActiveClassTab] = useState<"students" | "pending">("students");
  const [pendingRequests, setPendingRequests] = useState<ClassStudent[]>([]);
  const [reviewingStudentId, setReviewingStudentId] = useState<string | null>(null);
  const [bulkReviewing, setBulkReviewing] = useState(false);

  // Modals for Student CRUD
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [addStudentTab, setAddStudentTab] = useState<"csv" | "manual" | "search" | "batch">("csv");
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualDob, setManualDob] = useState("");

  // CSV / Excel import inside class
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<StudentImportItem[]>([]);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState("");
  const [importResult, setImportResult] = useState<{
    created: number;
    updated: number;
    errors: string[];
    students: UserProfile[];
  } | null>(null);

  // Show password toggle in class student list
  const [showPassMap, setShowPassMap] = useState<Record<string, boolean>>({});

  // Search existing registered users
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [userSearchResults, setUserSearchResults] = useState<UserProfile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Batch import paste text
  const [batchText, setBatchText] = useState("");

  // Edit student modal
  const [showEditStudentModal, setShowEditStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<ClassStudent | null>(null);
  const [editStudentName, setEditStudentName] = useState("");
  const [editStudentEmail, setEditStudentEmail] = useState("");
  const [editStudentCode, setEditStudentCode] = useState("");

  // Operation loading states
  const [savingAction, setSavingAction] = useState(false);

  // Selection, "Thao tác" dropdown, delete confirmation modal & right-side toast
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [actionMenuPos, setActionMenuPos] = useState<{ top: number; right: number } | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const actionMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    open: boolean;
    studentsToRemove: ClassStudent[];
  }>({ open: false, studentsToRemove: [] });
  const [deletingStudents, setDeletingStudents] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    type: "success" | "error";
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!actionMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        actionMenuRef.current &&
        !actionMenuRef.current.contains(target) &&
        actionMenuBtnRef.current &&
        !actionMenuBtnRef.current.contains(target)
      ) {
        setActionMenuOpen(false);
      }
    };
    const handleCloseOnScroll = () => setActionMenuOpen(false);
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleCloseOnScroll, true);
    window.addEventListener("resize", handleCloseOnScroll);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleCloseOnScroll, true);
      window.removeEventListener("resize", handleCloseOnScroll);
    };
  }, [actionMenuOpen]);

  // Reset selection state when switching classes or tabs
  useEffect(() => {
    setSelectionMode(false);
    setSelectedStudentIds(new Set());
    setActionMenuOpen(false);
  }, [activeClass?.id, activeClassTab]);

  useEffect(() => {
    if (userProfile?.uid) {
      loadClasses();
      if (typeof getAllTeachers === "function") {
        getAllTeachers().then(setAllTeachers).catch(() => {});
      }
    }
  }, [userProfile?.uid]);

  // When active class changes, load its students
  useEffect(() => {
    if (activeClass?.id) {
      loadStudents(activeClass.id);
    }
  }, [activeClass?.id]);

  async function loadClasses() {
    setLoading(true);
    try {
      const list = await getClasses(userProfile?.uid);
      setClasses(list);

      // Nếu có query param classId và chưa mở lớp nào, tự động mở lớp tương ứng
      if (urlClassId && !activeClass) {
        const target = list.find((c) => c.id === urlClassId);
        if (target) {
          setActiveClass(target);
          return;
        }
      }

      // Keep active class synced if open
      if (activeClass) {
        const updated = list.find((c) => c.id === activeClass.id);
        if (updated) setActiveClass(updated);
      }
    } catch (err: any) {
      console.error("Lỗi tải lớp:", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadStudents(classId: string) {
    setStudentsLoading(true);
    try {
      const [list, pending] = await Promise.all([
        getClassStudents(classId),
        getPendingClassRequests(classId),
      ]);
      setStudents(list);
      setPendingRequests(pending);
    } catch (err) {
      console.error("Lỗi tải danh sách học sinh:", err);
    } finally {
      setStudentsLoading(false);
    }
  }

  const handleReviewRequest = async (
    studentId: string,
    decision: "approved" | "rejected"
  ) => {
    if (!activeClass || !userProfile?.uid) return;
    setReviewingStudentId(studentId);
    try {
      await reviewClassStudentRequest(
        activeClass.id,
        studentId,
        userProfile.uid,
        decision
      );
      await loadStudents(activeClass.id);
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi khi xử lý phê duyệt: " + err.message);
    } finally {
      setReviewingStudentId(null);
    }
  };

  const handleApproveAllPending = async () => {
    if (!activeClass || !userProfile?.uid || pendingRequests.length === 0) return;
    if (
      !confirm(
        `Bạn có chắc chắn muốn phê duyệt tất cả ${pendingRequests.length} học sinh đang chờ vào lớp?`
      )
    )
      return;
    setBulkReviewing(true);
    try {
      for (const req of pendingRequests) {
        await reviewClassStudentRequest(
          activeClass.id,
          req.studentId,
          userProfile.uid,
          "approved"
        );
      }
      await loadStudents(activeClass.id);
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi khi phê duyệt hàng loạt: " + err.message);
    } finally {
      setBulkReviewing(false);
    }
  };

  // Copy code helper
  const handleCopyCode = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Class CRUD Handlers
  const handleOpenCreateClass = () => {
    setClassNameInput("");
    setClassDescInput("");
    setClassSubjectInput("");
    setClassGradeInput("");
    setClassTeacherIdInput(userProfile?.uid || "");
    setClassTeacherNameInput(userProfile?.name || "");
    setShowCreateClassModal(true);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classNameInput.trim() || !userProfile?.uid) return;

    setSavingAction(true);
    try {
      const selectedTid = classTeacherIdInput || userProfile.uid;
      const selectedTname = classTeacherNameInput || userProfile.name || "";
      const initialTeacherIds = Array.from(new Set([userProfile.uid, selectedTid]));

      const created = await createClass(
        classNameInput.trim(),
        selectedTid,
        classDescInput.trim(),
        {
          subject: classSubjectInput.trim(),
          grade: classGradeInput.trim(),
          teacherName: selectedTname,
          teacherIds: initialTeacherIds,
        }
      );
      setShowCreateClassModal(false);
      setClassNameInput("");
      setClassDescInput("");
      setClassSubjectInput("");
      setClassGradeInput("");
      await loadClasses();
      setActiveClass(created);
    } catch (err: any) {
      alert("Lỗi tạo lớp: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleOpenEditClass = (cls: ClassRoom) => {
    setEditingClass(cls);
    setClassNameInput(cls.name);
    setClassDescInput(cls.description || "");
    setClassSubjectInput(cls.subject || "");
    setClassGradeInput(cls.grade || "");
    setClassTeacherIdInput(cls.teacherId || userProfile?.uid || "");
    setClassTeacherNameInput(cls.teacherName || userProfile?.name || "");
    setShowEditClassModal(true);
  };

  const handleUpdateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !classNameInput.trim()) return;

    setSavingAction(true);
    try {
      const selectedTid = classTeacherIdInput || editingClass.teacherId;
      const selectedTname = classTeacherNameInput || editingClass.teacherName;
      const updatedTeacherIds = Array.from(
        new Set([...(editingClass.teacherIds || []), selectedTid])
      );

      await updateClass(editingClass.id, {
        name: classNameInput.trim(),
        description: classDescInput.trim(),
        subject: classSubjectInput.trim(),
        grade: classGradeInput.trim(),
        teacherId: selectedTid,
        teacherName: selectedTname,
        teacherIds: updatedTeacherIds,
      });
      setShowEditClassModal(false);
      setEditingClass(null);
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi cập nhật lớp: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !teacherToAssignId) return;

    const teacherObj = allTeachers.find((t) => t.uid === teacherToAssignId);
    if (!teacherObj) return;

    setAssigningTeacher(true);
    try {
      await assignTeacherToClass(activeClass.id, teacherObj.uid, teacherObj.name);
      const updatedIds = Array.from(
        new Set([...(activeClass.teacherIds || [activeClass.teacherId]), teacherObj.uid])
      );
      setActiveClass({
        ...activeClass,
        teacherIds: updatedIds,
      });
      setTeacherToAssignId("");
      await loadClasses();
      alert(`Đã phân công giáo viên "${teacherObj.name}" vào phụ trách lớp "${activeClass.name}" thành công!`);
    } catch (err: any) {
      alert("Lỗi phân công giáo viên: " + err.message);
    } finally {
      setAssigningTeacher(false);
    }
  };

  const handleRemoveTeacher = async (teacherId: string, teacherName: string) => {
    if (!activeClass) return;
    if (activeClass.teacherId === teacherId && (activeClass.teacherIds?.length || 1) <= 1) {
      alert("Không thể xóa giáo viên phụ trách duy nhất của lớp!");
      return;
    }
    if (!confirm(`Bạn có chắc muốn bỏ quyền phụ trách lớp của giáo viên "${teacherName}"?`)) return;

    try {
      await removeTeacherFromClass(activeClass.id, teacherId);
      const updatedIds = (activeClass.teacherIds || []).filter((id) => id !== teacherId);
      setActiveClass({
        ...activeClass,
        teacherIds: updatedIds,
      });
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi xóa quyền giáo viên: " + err.message);
    }
  };

  const handleDeleteClass = async (classId: string, className: string) => {
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa lớp "${className}"?\nToàn bộ dữ liệu học sinh trong lớp sẽ được dọn dẹp khỏi lớp này.`
      )
    ) {
      return;
    }
    try {
      await deleteClass(classId);
      if (activeClass?.id === classId) {
        setActiveClass(null);
      }
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi xóa lớp: " + err.message);
    }
  };

  // Student CRUD Handlers
  const handleOpenAddStudent = (targetCls?: ClassRoom) => {
    if (targetCls) {
      setActiveClass(targetCls);
    }
    setManualName("");
    setManualEmail("");
    setManualCode("");
    setManualDob("");
    setUserSearchTerm("");
    setUserSearchResults([]);
    setBatchText("");
    setImportFile(null);
    setImportPreview([]);
    setImportError("");
    setImportResult(null);
    setAddStudentTab("csv");
    setShowAddStudentModal(true);
  };

  const existingClassUsernameSet = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.username) set.add(s.username.trim().toLowerCase());
      if (s.studentEmail && s.studentEmail.endsWith("@lms.local")) {
        set.add(s.studentEmail.replace(/@lms\.local$/, "").toLowerCase());
      }
    });
    return set;
  }, [students]);

  const resolvedImportPreview = useMemo(() => {
    const used = new Set<string>(existingClassUsernameSet);
    return importPreview.map((item) => {
      const explicitUser = item.username?.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
      const genUser =
        explicitUser && !used.has(explicitUser)
          ? explicitUser
          : generateStudentUsername(item.name || "", used);
      used.add(genUser);
      const genPass = item.password?.trim() || formatDobToPassword(item.dob);
      return {
        ...item,
        username: genUser,
        password: genPass,
      };
    });
  }, [importPreview, existingClassUsernameSet]);

  const previewManualUsername = useMemo(() => {
    if (!manualName.trim()) return "—";
    return generateStudentUsername(manualName, existingClassUsernameSet);
  }, [manualName, existingClassUsernameSet]);

  const previewManualPassword = useMemo(() => {
    if (!manualDob.trim()) return "123456";
    return formatDobToPassword(manualDob);
  }, [manualDob]);

  const handleClassFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportError("");
    setImportResult(null);
    try {
      const items = await parseStudentFile(file);
      if (items.length === 0) {
        setImportError("File không có dữ liệu học sinh.");
        setImportPreview([]);
      } else {
        setImportPreview(items);
      }
    } catch (err: any) {
      setImportError(err?.message || "Lỗi đọc file.");
      setImportPreview([]);
    }
  };

  const handleConfirmClassImport = async () => {
    if (!activeClass || !resolvedImportPreview.length || !userProfile?.uid) return;
    setImportLoading(true);
    setImportError("");
    try {
      const res = await importStudentsFromCsvOrExcel(
        resolvedImportPreview,
        userProfile.uid,
        activeClass.id
      );
      setImportResult({
        created: res.created,
        updated: res.updated,
        errors: res.errors,
        students: res.students,
      });
      await loadStudents(activeClass.id);
      await loadClasses();
    } catch (err: any) {
      setImportError(err?.message || "Lỗi nhập danh sách học sinh.");
    } finally {
      setImportLoading(false);
    }
  };

  const handleManualAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !manualName.trim()) return;

    setSavingAction(true);
    try {
      const studentNameAdded = manualName.trim();
      await addStudentToClass(
        activeClass.id,
        {
          studentName: studentNameAdded,
          studentEmail: manualEmail.trim(),
          studentCode: manualCode.trim(),
          dob: manualDob.trim(),
        },
        userProfile?.uid
      );
      setShowAddStudentModal(false);
      setManualName("");
      setManualEmail("");
      setManualCode("");
      setManualDob("");
      await loadStudents(activeClass.id);
      await loadClasses();
      alert(`Đã thêm thành công học sinh "${studentNameAdded}" vào lớp!`);
    } catch (err: any) {
      alert("Lỗi thêm học sinh: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const searchDebounceRef = useRef<any>(null);

  const handleSearchRegisteredUsers = (term: string) => {
    setUserSearchTerm(term);
    if (!term.trim()) {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      setUserSearchResults([]);
      setSearchingUsers(false);
      return;
    }

    setSearchingUsers(true);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchRegisteredStudents(term, 20);
        setUserSearchResults(results);
      } catch (err) {
        console.error("Tìm kiếm học sinh:", err);
      } finally {
        setSearchingUsers(false);
      }
    }, 300);
  };

  const handleAddExistingUser = async (user: UserProfile) => {
    if (!activeClass) return;
    setSavingAction(true);
    try {
      await addStudentToClass(
        activeClass.id,
        {
          studentId: user.uid,
          studentName: user.name || "Học sinh",
          studentEmail: user.email,
          studentCode: user.studentCode,
        },
        userProfile?.uid
      );
      setUserSearchResults((prev) => prev.filter((u) => u.uid !== user.uid));
      await loadStudents(activeClass.id);
      await loadClasses();
      alert(`Đã thêm học sinh "${user.name}" vào lớp thành công!`);
    } catch (err: any) {
      alert("Lỗi thêm học sinh: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleBatchAddStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !batchText.trim() || !userProfile?.uid) return;

    const lines = batchText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return;

    const items: StudentImportItem[] = [];
    for (const line of lines) {
      const parts = line.split(/[,;\t]+/).map((p) => p.trim());
      const name = parts[0];
      if (!name) continue;
      let email = "";
      let dob = "";
      let studentCode = "";

      for (let i = 1; i < parts.length; i++) {
        const val = parts[i];
        if (!val) continue;
        if (val.includes("@")) {
          email = val;
        } else if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(val) || /^\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}$/.test(val) || /^\d{6,8}$/.test(val)) {
          dob = val;
        } else if (!studentCode) {
          studentCode = val;
        }
      }

      items.push({ name, studentCode, dob, email });
    }

    if (items.length === 0) return;

    setSavingAction(true);
    try {
      const res = await importStudentsFromCsvOrExcel(items, userProfile.uid, activeClass.id);
      alert(`Đã thêm ${res.created + res.updated} học sinh vào lớp!`);
      setShowAddStudentModal(false);
      setBatchText("");
      await loadStudents(activeClass.id);
      await loadClasses();
    } catch (err: any) {
      alert("Lỗi nhập danh sách học sinh: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleOpenEditStudent = (st: ClassStudent) => {
    setEditingStudent(st);
    setEditStudentName(st.studentName);
    setEditStudentEmail(st.studentEmail || "");
    setEditStudentCode(st.studentCode || "");
    setShowEditStudentModal(true);
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !editingStudent || !editStudentName.trim()) return;

    setSavingAction(true);
    try {
      await updateStudentInClass(activeClass.id, editingStudent.studentId, {
        studentName: editStudentName.trim(),
        studentEmail: editStudentEmail.trim(),
        studentCode: editStudentCode.trim(),
      });
      setShowEditStudentModal(false);
      setEditingStudent(null);
      await loadStudents(activeClass.id);
    } catch (err: any) {
      alert("Lỗi cập nhật học sinh: " + err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleRemoveStudent = (student: ClassStudent) => {
    if (!activeClass) return;
    setDeleteConfirmModal({
      open: true,
      studentsToRemove: [student],
    });
  };

  const handleToggleSelectStudent = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const handleOpenDeleteSelected = () => {
    const targets = students.filter((s) => selectedStudentIds.has(s.studentId));
    if (targets.length === 0) return;
    setActionMenuOpen(false);
    setDeleteConfirmModal({
      open: true,
      studentsToRemove: targets,
    });
  };

  const handleConfirmDeleteStudents = async () => {
    if (!activeClass || deleteConfirmModal.studentsToRemove.length === 0) return;
    setDeletingStudents(true);
    const ids = deleteConfirmModal.studentsToRemove.map((s) => s.studentId);
    try {
      const removedCount = await removeStudentsFromClass(
        activeClass.id,
        ids,
        userProfile?.uid
      );
      setDeleteConfirmModal({ open: false, studentsToRemove: [] });
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      if (ids.length >= students.length) {
        setSelectionMode(false);
      }
      await loadStudents(activeClass.id);
      await loadClasses();
      showToast(
        removedCount === 1
          ? `Đã xóa học sinh "${deleteConfirmModal.studentsToRemove[0].studentName}" khỏi lớp ${activeClass.name}.`
          : `Đã xóa ${removedCount} học sinh khỏi lớp ${activeClass.name}.`,
        "success"
      );
    } catch (err: any) {
      showToast("Lỗi xóa học sinh: " + (err?.message || "Vui lòng thử lại"), "error");
    } finally {
      setDeletingStudents(false);
    }
  };

  const handleExportStudentsExcel = async () => {
    if (!activeClass || students.length === 0) return;
    await exportClassStudentsToExcel(activeClass.name, filteredStudents);
  };

  // Danh sách các lớp hành chính của các học sinh hiện đang có mặt trong lớp học bộ môn
  const enrolledAdminClasses = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.className && s.className.trim()) {
        set.add(s.className.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  }, [students]);

  // Lọc học sinh trong lớp học bộ môn theo ô tìm kiếm và bộ lọc lớp hành chính
  const filteredStudents = useMemo(() => {
    let result = students;
    if (filterEnrolledAdminClass !== "all") {
      result = result.filter((s) => (s.className || "").trim() === filterEnrolledAdminClass);
    }
    const q = studentSearchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (s) =>
          (s.studentName && s.studentName.toLowerCase().includes(q)) ||
          (s.studentEmail && s.studentEmail.toLowerCase().includes(q)) ||
          (s.studentCode && s.studentCode.toLowerCase().includes(q)) ||
          (s.className && s.className.toLowerCase().includes(q))
      );
    }
    return result;
  }, [students, filterEnrolledAdminClass, studentSearchQuery]);

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          {/* ================= VIEW 1: QUẢN LÝ DANH SÁCH LỚP HỌC ================= */}
          {!activeClass ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-4 border-b border-light-outline-variant">
                <div>
                  <span className="inline-block text-xs font-bold uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                    GIÁO VIÊN • LỚP HỌC PHẦN
                  </span>
                  <h1 className="font-headline text-headline-lg font-bold text-light-on-surface tracking-tight">
                    Quản lý Lớp học phần
                  </h1>
                </div>

                <button
                  type="button"
                  onClick={handleOpenCreateClass}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-xs font-bold transition-colors self-start sm:self-auto cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]">add_box</span>
                  <span>Thêm lớp học mới</span>
                </button>
              </div>

              {loading ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant p-12 text-center">
                  <div className="w-7 h-7 border-2 border-light-primary border-t-transparent animate-spin mx-auto" />
                  <p className="text-xs text-light-on-surface-variant mt-3 font-semibold">
                    Đang tải danh sách lớp...
                  </p>
                </div>
              ) : classes.length === 0 ? (
                <div className="bg-light-surface-container-lowest p-10 border border-light-outline-variant text-center space-y-3">
                  <div className="w-10 h-10 bg-action-add-container text-on-action-add-container flex items-center justify-center mx-auto">
                    <span className="material-symbols-outlined text-[20px]">school</span>
                  </div>
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Chưa có lớp học phần nào
                  </h3>
                  <button
                    type="button"
                    onClick={handleOpenCreateClass}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-xs font-bold cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    <span>Tạo lớp học ngay</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {classes.map((cls) => (
                    <div
                      key={cls.id}
                      className="bg-light-surface-container-lowest border border-light-outline-variant p-3 hover:border-light-primary transition-colors flex flex-col justify-between gap-2.5 group"
                    >
                      <div className="space-y-1.5">
                        {/* Top row: Subject/Grade tags + Edit/Delete */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1 min-w-0">
                            {cls.subject && (
                              <span className="px-1.5 py-0.5 text-xs font-bold bg-action-add-container text-on-action-add-container">
                                {cls.subject}
                              </span>
                            )}
                            {cls.grade && (
                              <span className="px-1.5 py-0.5 text-xs font-bold bg-light-surface-container-low text-light-on-surface-variant">
                                {cls.grade}
                              </span>
                            )}
                            {!cls.subject && !cls.grade && (
                              <span className="px-1.5 py-0.5 text-xs font-bold bg-light-surface-container-low text-light-on-surface-variant">
                                Lớp học phần
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditClass(cls)}
                              className="w-7 h-7 flex items-center justify-center text-light-on-surface-variant hover:text-action-add hover:bg-light-surface transition-colors cursor-pointer"
                              title="Sửa thông tin lớp"
                            >
                              <span className="material-symbols-outlined text-[15px]">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClass(cls.id, cls.name)}
                              className="w-7 h-7 flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container transition-colors cursor-pointer"
                              title="Xóa lớp"
                            >
                              <span className="material-symbols-outlined text-[15px]">delete</span>
                            </button>
                          </div>
                        </div>

                        <h3 className="font-headline text-sm font-bold text-light-on-surface leading-snug line-clamp-1 group-hover:text-action-add transition-colors">
                          {cls.name}
                        </h3>

                        <div className="flex items-center justify-between text-xs text-light-on-surface-variant pt-1 border-t border-light-outline-variant">
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-light-on-surface tabular-nums">
                            <span className="material-symbols-outlined text-[14px] text-action-add">group</span>
                            {cls.studentCount || 0} HS
                          </span>
                          <span className="truncate max-w-[140px]" title={cls.teacherName || ""}>
                            {cls.teacherName || "—"}
                            {cls.teacherIds && cls.teacherIds.length > 1 && ` (+${cls.teacherIds.length - 1})`}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {/* Compact Join Code Row */}
                        <div className="px-2.5 py-1.5 bg-light-surface border border-light-outline-variant flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-light-on-surface-variant">Mã:</span>
                            <span className="font-mono text-xs font-bold text-action-add tracking-wider">
                              {cls.joinCode}
                            </span>
                          </div>

                            <button
                            type="button"
                            onClick={() => handleCopyCode(cls.joinCode, cls.id)}
                            className={`h-6 px-1.5 text-xs inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                              copiedId === cls.id
                                ? "text-light-success"
                                : "text-light-on-surface/50 hover:text-light-on-surface hover:bg-light-surface-container-low"
                            }`}
                          >
                            <span className="material-symbols-outlined text-[13px] opacity-70">
                              {copiedId === cls.id ? "check" : "content_copy"}
                            </span>
                            <span>
                              {copiedId === cls.id ? "Đã sao chép" : ""}
                            </span>
                          </button>
                        </div>

                        {/* Compact Balanced Button */}
                        <button
                          type="button"
                          onClick={() => setActiveClass(cls)}
                          className="w-full h-8 px-3 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-label text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]">groups</span>
                          <span>Quản lý học sinh</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            /* ================= VIEW 2: CHI TIẾT & QUẢN LÝ HỌC SINH CỦA LỚP ================= */
            <div className="space-y-3">
              {/* Breadcrumb & Navigation */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveClass(null)}
                  className="inline-flex items-center gap-1.5 h-8 text-xs font-bold text-light-primary hover:underline self-start cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                  <span>Quay lại danh sách lớp</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenEditClass(activeClass)}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[15px]">edit</span>
                    <span>Sửa lớp</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportStudentsExcel}
                    disabled={students.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 bg-light-success hover:bg-light-success-hover text-light-on-success font-label text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[15px]">download</span>
                    <span>Xuất Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAssignTeacherModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                    title="Phân công giáo viên bộ môn phụ trách"
                  >
                    <span className="material-symbols-outlined text-[15px]">school</span>
                    <span>Phân công GV ({activeClass.teacherIds?.length || 1})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenAddStudent()}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[15px]">person_add</span>
                    <span>Thêm học sinh</span>
                  </button>
                </div>
              </div>

              {/* Compact Class Header Banner */}
              <div className="bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {activeClass.subject && (
                      <span className="px-2 py-0.5 text-xs font-bold bg-action-add-container text-on-action-add-container">
                        {activeClass.subject}
                      </span>
                    )}
                    {activeClass.grade && (
                      <span className="px-2 py-0.5 text-xs font-bold bg-light-surface-container-low text-light-on-surface-variant">
                        {activeClass.grade}
                      </span>
                    )}
                    <span className="px-2 py-0.5 text-xs font-bold bg-light-success-container text-on-success-container inline-flex items-center gap-1">
                      <span className="material-symbols-outlined text-[13px]">school</span>
                      GV: {activeClass.teacherName || "—"}
                    </span>
                  </div>

                  <h1 className="font-headline text-headline-md font-bold text-light-on-surface tracking-tight truncate">
                    {activeClass.name}
                  </h1>
                </div>

                {/* Compact Mã lớp & Sĩ số */}
                <div className="flex items-center gap-3 bg-light-surface px-3 py-2 border border-light-outline-variant shrink-0">
                  <div className="flex items-baseline gap-1.5 pr-3 border-r border-light-outline-variant">
                    <span className="text-xs font-bold text-light-on-surface-variant">Sĩ số:</span>
                    <span className="font-mono text-sm font-bold text-light-on-surface tabular-nums">
                      {students.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-light-on-surface-variant">Mã:</span>
                    <span className="font-mono text-sm font-bold text-action-add tracking-wider">
                      {activeClass.joinCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(activeClass.joinCode, activeClass.id)}
                      className={`w-7 h-7 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer ${
                        copiedId === activeClass.id
                          ? "bg-light-success text-light-on-success"
                          : "bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low"
                      }`}
                      title="Sao chép mã"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        {copiedId === activeClass.id ? "check" : "content_copy"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Tabs chuyển đổi: Học sinh chính thức vs Yêu cầu chờ duyệt */}
              <div className="flex items-center border-b border-light-outline-variant bg-light-surface-container-lowest">
                <button
                  type="button"
                  onClick={() => setActiveClassTab("students")}
                  className={`py-2.5 px-4 font-label text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    activeClassTab === "students"
                      ? "text-light-on-surface border-light-primary bg-light-surface"
                      : "text-light-on-surface-variant border-transparent hover:text-light-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">groups</span>
                  <span>Danh sách học sinh ({students.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveClassTab("pending")}
                  className={`py-2.5 px-4 font-label text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                    activeClassTab === "pending"
                      ? "text-light-on-surface border-action-add bg-light-surface"
                      : "text-light-on-surface-variant border-transparent hover:text-light-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-light-warning">schedule</span>
                  <span>Yêu cầu chờ duyệt</span>
                  {pendingRequests.length > 0 && (
                    <span className="px-1.5 py-0.5 text-xs font-mono font-bold bg-light-warning-container text-on-warning-container tabular-nums">
                      {pendingRequests.length}
                    </span>
                  )}
                </button>
              </div>

              {activeClassTab === "pending" ? (
                /* ================= VIEW 2B: QUẢN LÝ YÊU CẦU CHỜ PHÊ DUYỆT ================= */
                <div className="bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-light-surface">
                    <div>
                      <h3 className="font-headline text-sm font-bold text-light-on-surface flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-light-warning">schedule</span>
                        Yêu cầu chờ duyệt
                      </h3>
                    </div>

                    {pendingRequests.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkReviewing}
                        onClick={handleApproveAllPending}
                        className="h-8 px-3 bg-light-success hover:bg-light-success-hover text-light-on-success font-label text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 self-start sm:self-auto cursor-pointer whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-[15px]">check</span>
                        <span>{bulkReviewing ? "Đang duyệt..." : `Duyệt tất cả (${pendingRequests.length})`}</span>
                      </button>
                    )}
                  </div>

                  {studentsLoading ? (
                    <div className="flex flex-col items-center justify-center p-10">
                      <div className="w-6 h-6 border-2 border-light-warning border-t-transparent animate-spin" />
                      <p className="text-xs text-light-on-surface-variant mt-2.5 font-medium">
                        Đang tải danh sách chờ duyệt...
                      </p>
                    </div>
                  ) : pendingRequests.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <div className="w-10 h-10 bg-light-warning-container text-on-warning-container flex items-center justify-center mx-auto">
                        <span className="material-symbols-outlined text-[20px]">schedule</span>
                      </div>
                      <h4 className="font-headline text-sm font-bold text-light-on-surface">
                        Không có yêu cầu chờ duyệt
                      </h4>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-light-outline-variant bg-light-surface text-xs font-bold text-light-on-surface-variant uppercase tracking-wider">
                            <th className="py-2 px-3 w-12 text-center">STT</th>
                            <th className="py-2 px-3 min-w-[170px]">Họ và tên</th>
                            <th className="py-2 px-3 w-24">Mã HS</th>
                            <th className="py-2 px-3 min-w-[140px]">Email</th>
                            <th className="py-2 px-3 w-28">Thời gian</th>
                            <th className="py-2 px-3 w-36 text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant text-xs">
                          {pendingRequests.map((st, idx) => (
                            <tr key={st.studentId} className="hover:bg-light-surface transition-colors">
                              <td className="py-2 px-3 text-center font-mono text-light-on-surface-variant font-bold tabular-nums">{idx + 1}</td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-6 h-6 bg-light-warning-container text-on-warning-container font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                                    {st.studentName ? st.studentName.charAt(0) : "H"}
                                  </div>
                                  <span className="font-bold text-light-on-surface truncate">{st.studentName}</span>
                                  {st.className && (
                                    <span className="px-1.5 py-0.5 bg-light-surface text-light-on-surface-variant font-mono text-xs shrink-0">
                                      {st.className}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-light-on-surface tabular-nums whitespace-nowrap">
                                {st.studentCode || "—"}
                              </td>
                              <td className="py-2 px-3 text-light-on-surface-variant whitespace-nowrap">
                                {st.studentEmail || "—"}
                              </td>
                              <td className="py-2 px-3 font-mono text-light-on-surface-variant text-xs whitespace-nowrap tabular-nums">
                                {formatDate(st.requestedAt)}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={reviewingStudentId === st.studentId}
                                    onClick={() => handleReviewRequest(st.studentId, "approved")}
                                    className="h-7 px-2.5 bg-light-success hover:bg-light-success-hover text-light-on-success font-bold text-xs inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                                    title="Duyệt vào lớp"
                                  >
                                    <span className="material-symbols-outlined text-[14px]">check</span>
                                    <span>{reviewingStudentId === st.studentId ? "..." : "Duyệt"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewingStudentId === st.studentId}
                                    onClick={() => handleReviewRequest(st.studentId, "rejected")}
                                    className="h-7 px-2.5 border border-light-error text-light-error hover:bg-light-error-container font-bold text-xs transition-colors inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                    title="Từ chối yêu cầu"
                                  >
                                    <span className="material-symbols-outlined text-[14px]">close</span>
                                    <span>Từ chối</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                /* ================= VIEW 2A: DANH SÁCH HỌC SINH CHÍNH THỨC ================= */
                <>
                  {/* Student Search & Filters Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-light-surface-container-lowest border border-light-outline-variant p-2.5">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-xl">
                      {/* Ô tìm kiếm */}
                      <div className="relative flex-1">
                        <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2">
                          search
                        </span>
                        <input
                          type="text"
                          value={studentSearchQuery}
                          onChange={(e) => setStudentSearchQuery(e.target.value)}
                          placeholder="Tìm theo tên, mã HS, lớp..."
                          className="w-full h-8 pl-8 pr-7 border border-light-outline-variant bg-light-surface text-xs text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary"
                        />
                        {studentSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setStudentSearchQuery("")}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">close</span>
                          </button>
                        )}
                      </div>

                      {/* Lọc theo lớp hành chính */}
                      {enrolledAdminClasses.length > 0 && (
                        <select
                          value={filterEnrolledAdminClass}
                          onChange={(e) => setFilterEnrolledAdminClass(e.target.value)}
                          className="h-8 px-2.5 border border-light-outline-variant bg-light-surface text-xs font-bold text-light-on-surface focus:outline-none focus:border-light-primary"
                        >
                          <option value="all">Tất cả lớp ({students.length})</option>
                          {enrolledAdminClasses.map((ac) => (
                            <option key={ac} value={ac}>
                              Lớp: {ac}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(selectionMode || selectedStudentIds.size > 0) && (
                        <>
                          {selectedStudentIds.size > 0 && (
                            <button
                              type="button"
                              onClick={handleOpenDeleteSelected}
                              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 bg-light-error hover:opacity-90 text-light-on-error font-label text-xs font-bold rounded-none transition-colors cursor-pointer tabular-nums whitespace-nowrap"
                            >
                              <span className="material-symbols-outlined text-[15px]">delete</span>
                              <span>
                                {selectedStudentIds.size === filteredStudents.length &&
                                filteredStudents.length > 0
                                  ? `Xóa toàn bộ (${selectedStudentIds.size})`
                                  : `Xóa (${selectedStudentIds.size})`}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectionMode(false);
                              setSelectedStudentIds(new Set());
                            }}
                            className="inline-flex items-center justify-center gap-1 h-8 px-3 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface font-label text-xs font-bold rounded-none transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Hủy chọn
                          </button>
                        </>
                      )}

                      <span className="font-mono text-xs font-bold text-light-on-surface-variant shrink-0 tabular-nums">
                        {filteredStudents.length}/{students.length} học sinh
                      </span>
                    </div>
                  </div>

              {/* Compact Balanced Student Table */}
              <div className="bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                {studentsLoading ? (
                  <div className="flex flex-col items-center justify-center p-10">
                    <div className="w-6 h-6 border-2 border-light-primary border-t-transparent animate-spin" />
                    <p className="text-xs text-light-on-surface-variant mt-2.5 font-medium">
                      Đang tải danh sách học sinh...
                    </p>
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <div className="w-10 h-10 bg-action-add-container text-on-action-add-container flex items-center justify-center mx-auto">
                      <span className="material-symbols-outlined text-[20px]">groups</span>
                    </div>
                    {students.length === 0 ? (
                      <div>
                        <h4 className="font-headline text-sm font-bold text-light-on-surface">
                          Chưa có học sinh nào trong lớp
                        </h4>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                          <button
                            type="button"
                            onClick={() => handleOpenAddStudent()}
                            className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-xs font-bold transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">person_add</span>
                            <span>Thêm học sinh / Nhập CSV</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <h4 className="font-headline text-sm font-bold text-light-on-surface">
                          Không tìm thấy học sinh
                        </h4>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-light-surface text-light-on-surface-variant font-bold uppercase tracking-wider border-b border-light-outline-variant text-xs">
                        <tr>
                          {selectionMode && (
                            <th className="py-2 px-3 w-9 text-center">
                              <input
                                type="checkbox"
                                aria-label="Chọn tất cả học sinh"
                                checked={
                                  filteredStudents.length > 0 &&
                                  filteredStudents.every((s) =>
                                    selectedStudentIds.has(s.studentId)
                                  )
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedStudentIds(
                                      new Set(filteredStudents.map((s) => s.studentId))
                                    );
                                  } else {
                                    setSelectedStudentIds(new Set());
                                  }
                                }}
                                className="w-3.5 h-3.5 rounded-none border-light-outline text-action-add focus:ring-0 cursor-pointer"
                              />
                            </th>
                          )}
                          <th className="py-2 px-3 w-12 text-center">STT</th>
                          <th className="py-2 px-3 min-w-[170px]">Họ và tên</th>
                          <th className="py-2 px-3 min-w-[120px]">Username</th>
                          <th className="py-2 px-3 w-28">Mật khẩu</th>
                          <th className="py-2 px-3 w-24">Mã HS</th>
                          <th className="py-2 px-3 w-28">Ngày vào lớp</th>
                          <th className="py-2 px-3 w-28 text-right">
                            <button
                              ref={actionMenuBtnRef}
                              type="button"
                              onClick={(e) => {
                                if (actionMenuOpen) {
                                  setActionMenuOpen(false);
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                setActionMenuPos({
                                  top: rect.bottom + 4,
                                  right: Math.max(8, window.innerWidth - rect.right),
                                });
                                setActionMenuOpen(true);
                              }}
                              className={`inline-flex items-center justify-center gap-1 h-7 px-2 border rounded-none text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                                actionMenuOpen || selectionMode
                                  ? "bg-light-primary text-light-on-primary border-light-primary"
                                  : "bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low"
                              }`}
                            >
                              <span>Thao tác</span>
                              <span className="material-symbols-outlined text-[15px]">
                                {actionMenuOpen ? "expand_less" : "expand_more"}
                              </span>
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant text-xs text-light-on-surface">
                        {filteredStudents.map((st, idx) => {
                          const isPassVisible = Boolean(showPassMap[st.studentId]);
                          const isSelected = selectedStudentIds.has(st.studentId);
                          return (
                          <tr
                            key={st.studentId}
                            className={`transition-colors ${
                              isSelected ? "bg-action-add-container/40" : "hover:bg-light-surface"
                            }`}
                          >
                            {selectionMode && (
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Chọn ${st.studentName}`}
                                  checked={isSelected}
                                  onChange={() => handleToggleSelectStudent(st.studentId)}
                                  className="w-3.5 h-3.5 rounded-none border-light-outline text-action-add focus:ring-0 cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="py-2 px-3 text-center font-mono text-light-on-surface-variant font-semibold tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 bg-action-add-container text-on-action-add-container font-bold flex items-center justify-center text-xs shrink-0">
                                  {st.studentName.charAt(0).toUpperCase()}
                                </div>
                                <span className="font-bold text-light-on-surface truncate">
                                  {st.studentName}
                                </span>
                                {st.className && (
                                  <span className="px-1.5 py-0.5 bg-light-surface text-light-on-surface-variant font-mono text-xs shrink-0">
                                    {st.className}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono text-action-add font-semibold whitespace-nowrap">
                              {st.username || "—"}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {st.initialPassword ? (
                                <div className="flex items-center gap-1">
                                  <span className="font-mono text-light-on-surface bg-light-surface px-1.5 py-0.5 text-xs">
                                    {isPassVisible ? st.initialPassword : "••••••"}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowPassMap((prev) => ({
                                        ...prev,
                                        [st.studentId]: !prev[st.studentId],
                                      }))
                                    }
                                    className="w-6 h-6 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      {isPassVisible ? "visibility_off" : "visibility"}
                                    </span>
                                  </button>
                                </div>
                              ) : (
                                <span className="text-light-on-surface-variant">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono text-light-on-surface font-medium tabular-nums whitespace-nowrap">
                              {st.studentCode ? (
                                <span className="px-1.5 py-0.5 bg-light-surface text-light-on-surface">
                                  {st.studentCode}
                                </span>
                              ) : (
                                <span className="text-light-on-surface-variant">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono text-xs text-light-on-surface-variant whitespace-nowrap tabular-nums">
                              {formatDate(st.joinedAt)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditStudent(st)}
                                  className="w-7 h-7 inline-flex items-center justify-center text-light-on-surface-variant hover:text-action-add hover:bg-light-surface border border-transparent hover:border-light-outline-variant transition-colors cursor-pointer"
                                  title="Chỉnh sửa thông tin học sinh"
                                >
                                  <span className="material-symbols-outlined text-[15px]">edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStudent(st)}
                                  className="w-7 h-7 inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container border border-transparent hover:border-light-error transition-colors cursor-pointer"
                                  title="Xóa khỏi lớp"
                                >
                                  <span className="material-symbols-outlined text-[15px]">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

          {/* ================= MODAL TẠO LỚP HỌC MỚI ================= */}
          {showCreateClassModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-lg">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Thêm lớp học mới
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCreateClassModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                <form onSubmit={handleCreateClass} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Môn học
                      </label>
                      <select
                        value={classSubjectInput}
                        onChange={(e) => {
                          const sub = e.target.value;
                          setClassSubjectInput(sub);
                          if (!classNameInput && sub) {
                            setClassNameInput(sub);
                          }
                        }}
                        className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                      >
                        <option value="">-- Chọn môn học --</option>
                        {SUBJECT_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Khối lớp
                      </label>
                      <select
                        value={classGradeInput}
                        onChange={(e) => setClassGradeInput(e.target.value)}
                        className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                      >
                        <option value="">-- Chọn khối --</option>
                        {GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Giáo viên phụ trách môn học
                    </label>
                    <select
                      value={classTeacherIdInput}
                      onChange={(e) => {
                        const tid = e.target.value;
                        setClassTeacherIdInput(tid);
                        const found = allTeachers.find((t) => t.uid === tid);
                        if (found) setClassTeacherNameInput(found.name);
                      }}
                      className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                    >
                      {allTeachers.length > 0 ? (
                        allTeachers.map((t) => (
                          <option key={t.uid} value={t.uid}>
                            {t.name} ({t.email}){t.uid === userProfile?.uid ? " - (Bạn)" : ""}
                          </option>
                        ))
                      ) : (
                        <option value={userProfile?.uid || ""}>
                          {userProfile?.name || "Tôi"} ({userProfile?.email || ""})
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Tên lớp học <span className="text-light-error">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={classNameInput}
                      onChange={(e) => setClassNameInput(e.target.value)}
                      placeholder="Ví dụ: Toán 11A1, Vật lý 11A1, 10A3 - Tin học..."
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Mô tả / Ghi chú (tùy chọn)
                    </label>
                    <textarea
                      rows={3}
                      value={classDescInput}
                      onChange={(e) => setClassDescInput(e.target.value)}
                      placeholder="Ví dụ: Năm học 2025-2026, phòng máy 2..."
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => setShowCreateClassModal(false)}
                      className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs disabled:opacity-50 cursor-pointer"
                    >
                      {savingAction ? "Đang tạo..." : "Tạo lớp học"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= MODAL SỬA THÔNG TIN LỚP HỌC ================= */}
          {showEditClassModal && editingClass && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-lg">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Chỉnh sửa thông tin lớp
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowEditClassModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                <form onSubmit={handleUpdateClass} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Môn học
                      </label>
                      <select
                        value={classSubjectInput}
                        onChange={(e) => setClassSubjectInput(e.target.value)}
                        className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                      >
                        <option value="">-- Chọn môn học --</option>
                        {SUBJECT_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Khối lớp
                      </label>
                      <select
                        value={classGradeInput}
                        onChange={(e) => setClassGradeInput(e.target.value)}
                        className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                      >
                        <option value="">-- Chọn khối --</option>
                        {GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Giáo viên phụ trách
                    </label>
                    <select
                      value={classTeacherIdInput}
                      onChange={(e) => {
                        const tid = e.target.value;
                        setClassTeacherIdInput(tid);
                        const found = allTeachers.find((t) => t.uid === tid);
                        if (found) setClassTeacherNameInput(found.name);
                      }}
                      className="w-full px-3 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                    >
                      {allTeachers.length > 0 ? (
                        allTeachers.map((t) => (
                          <option key={t.uid} value={t.uid}>
                            {t.name} ({t.email}){t.uid === userProfile?.uid ? " - (Bạn)" : ""}
                          </option>
                        ))
                      ) : (
                        <option value={userProfile?.uid || ""}>
                          {userProfile?.name || "Tôi"} ({userProfile?.email || ""})
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Tên lớp học <span className="text-light-error">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={classNameInput}
                      onChange={(e) => setClassNameInput(e.target.value)}
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Mô tả lớp
                    </label>
                    <textarea
                      rows={3}
                      value={classDescInput}
                      onChange={(e) => setClassDescInput(e.target.value)}
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => {
                        const cls = editingClass;
                        setShowEditClassModal(false);
                        handleOpenAddStudent(cls);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-light-success-container hover:bg-light-success text-on-success-container hover:text-light-on-success font-bold text-xs transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">person_add</span>
                      Thêm học sinh
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowEditClassModal(false)}
                        className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingAction}
                        className="px-5 py-2 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-bold text-xs disabled:opacity-50 cursor-pointer"
                      >
                        {savingAction ? "Đang lưu..." : "Lưu thay đổi"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= MODAL PHÂN CÔNG GIÁO VIÊN PHỤ TRÁCH ================= */}
          {showAssignTeacherModal && activeClass && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-lg p-gutter-lg">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
                  <div>
                    <h3 className="font-headline text-headline-sm font-bold text-light-on-surface flex items-center gap-2">
                      <span className="material-symbols-outlined text-[20px] text-action-add">school</span>
                      Phân công giáo viên
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant mt-0.5">
                      {activeClass.name} ({activeClass.subject || "Chung"})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAssignTeacherModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {/* Danh sách giáo viên hiện tại */}
                <div className="space-y-2 mb-6">
                  <label className="block text-label-md font-bold text-light-on-surface">
                    Giáo viên hiện đang phụ trách ({activeClass.teacherIds?.length || 1})
                  </label>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {(() => {
                      const currentIds = Array.from(
                        new Set([activeClass.teacherId, ...(activeClass.teacherIds || [])])
                      );
                      return currentIds.map((tid) => {
                        const teacherObj = allTeachers.find((t) => t.uid === tid);
                        const isCreator = tid === activeClass.teacherId;
                        const name: string =
                          teacherObj?.name ||
                          (isCreator && activeClass.teacherName ? activeClass.teacherName : "") ||
                          "Giáo viên";
                        const email = teacherObj?.email || "";
                        return (
                          <div
                            key={tid}
                            className="p-3 bg-light-surface border border-light-outline-variant flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 bg-action-add-container text-on-action-add-container flex items-center justify-center font-bold text-xs">
                                {name.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <span className="font-bold text-xs text-light-on-surface flex items-center gap-1.5">
                                  {name}
                                  {isCreator && (
                                    <span className="px-1.5 py-0.5 text-xs font-bold bg-light-warning-container text-on-warning-container">
                                      Người tạo
                                    </span>
                                  )}
                                  {tid === userProfile?.uid && (
                                    <span className="px-1.5 py-0.5 text-xs font-bold bg-action-add-container text-on-action-add-container">
                                      Bạn
                                    </span>
                                  )}
                                </span>
                                {email && <span className="text-xs text-light-on-surface-variant">{email}</span>}
                              </div>
                            </div>

                            {!isCreator && currentIds.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveTeacher(tid, name)}
                                className="px-2.5 py-1 text-xs font-bold text-light-error border border-light-error hover:bg-light-error-container transition-colors cursor-pointer"
                              >
                                Bỏ quyền
                              </button>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* Form thêm giáo viên mới */}
                <form onSubmit={handleAssignTeacher} className="space-y-4 pt-4 border-t border-light-outline-variant">
                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Thêm giáo viên bộ môn vào lớp
                    </label>
                    <select
                      value={teacherToAssignId}
                      onChange={(e) => setTeacherToAssignId(e.target.value)}
                      className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm font-semibold focus:outline-none focus:border-light-primary bg-light-surface"
                    >
                      <option value="">-- Chọn giáo viên từ hệ thống --</option>
                      {allTeachers
                        .filter(
                          (t) =>
                            t.uid !== activeClass.teacherId &&
                            !(activeClass.teacherIds || []).includes(t.uid)
                        )
                        .map((t) => (
                          <option key={t.uid} value={t.uid}>
                            {t.name} ({t.email})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => setShowAssignTeacherModal(false)}
                      className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                    >
                      Đóng
                    </button>
                    <button
                      type="submit"
                      disabled={assigningTeacher || !teacherToAssignId}
                      className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {assigningTeacher ? "Đang thêm..." : "+ Thêm vào lớp"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= MODAL THÊM HỌC SINH VÀO LỚP ================= */}
          {showAddStudentModal && activeClass && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-2xl p-gutter-lg max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-light-outline-variant">
                  <div>
                    <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                      Thêm học sinh vào lớp
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant mt-0.5">
                      {activeClass.name}{activeClass.subject ? ` • ${activeClass.subject}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddStudentModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {/* Tab selector */}
                <div className="flex flex-wrap items-center border-b border-light-outline-variant mb-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAddStudentTab("csv")}
                    className={`flex-1 min-w-[120px] py-2.5 text-label-md font-bold border-b-2 transition-colors cursor-pointer ${
                      addStudentTab === "csv"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    Nhập CSV / Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddStudentTab("manual")}
                    className={`flex-1 min-w-[100px] py-2.5 text-label-md font-bold border-b-2 transition-colors cursor-pointer ${
                      addStudentTab === "manual"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    Thêm trực tiếp
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddStudentTab("search")}
                    className={`flex-1 min-w-[110px] py-2.5 text-label-md font-bold border-b-2 transition-colors cursor-pointer ${
                      addStudentTab === "search"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    Tìm tài khoản
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddStudentTab("batch")}
                    className={`flex-1 min-w-[110px] py-2.5 text-label-md font-bold border-b-2 transition-colors cursor-pointer ${
                      addStudentTab === "batch"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    Dán danh sách
                  </button>
                </div>

                <div className="overflow-y-auto flex-1 space-y-4">
                {/* TAB 0: NHẬP CSV / EXCEL VÀO LỚP */}
                {addStudentTab === "csv" && (
                  <div className="space-y-4">
                    <div className="border-2 border-dashed border-light-outline-variant hover:border-light-success p-6 text-center transition-colors bg-light-surface">
                      <span className="material-symbols-outlined text-[36px] text-light-success mb-2">
                        upload_file
                      </span>
                      <p className="text-body-sm font-bold text-light-on-surface">
                        Chọn file CSV hoặc Excel
                      </p>
                      <p className="text-xs text-light-on-surface-variant mt-0.5">
                        Họ và tên, Ngày sinh
                      </p>
                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        onChange={handleClassFileChange}
                        className="hidden"
                        id="class-student-csv-input"
                      />
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <label
                          htmlFor="class-student-csv-input"
                          className="px-4 py-2 text-xs font-bold bg-light-success hover:bg-light-success-hover text-light-on-success cursor-pointer transition-colors"
                        >
                          Chọn file
                        </label>
                        <button
                          type="button"
                          onClick={downloadStudentTemplateCsv}
                          className="px-3.5 py-2 text-xs font-semibold text-light-on-surface border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">download</span>
                          Mẫu CSV
                        </button>
                        <button
                          type="button"
                          onClick={downloadStudentTemplateExcel}
                          className="px-3.5 py-2 text-xs font-semibold text-light-on-surface border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">download</span>
                          Mẫu Excel
                        </button>
                      </div>
                      {importFile && (
                        <p className="mt-2 text-xs font-mono font-bold text-light-success">
                          {importFile.name}
                        </p>
                      )}
                    </div>

                    {importError && (
                      <div className="p-3 bg-light-error-container text-on-error-container text-xs flex items-center gap-2 font-semibold">
                        <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
                        {importError}
                      </div>
                    )}

                    {importResult && (
                      <div className="p-4 bg-light-success-container space-y-3">
                        <div className="flex items-center gap-2 text-on-success-container font-bold text-xs">
                          <span className="material-symbols-outlined text-[18px] text-light-success shrink-0">check_circle</span>
                          <span>
                            Đã thêm {importResult.created + importResult.updated} tài khoản vào {activeClass.name}
                          </span>
                        </div>
                        {importResult.students.length > 0 && (
                          <div className="border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden max-h-48 overflow-y-auto">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-light-surface text-light-on-surface border-b border-light-outline-variant sticky top-0">
                                <tr>
                                  <th className="py-2 px-3">Họ và tên</th>
                                  <th className="py-2 px-3">Username</th>
                                  <th className="py-2 px-3">Mật khẩu</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-light-outline-variant">
                                {importResult.students.map((st) => (
                                  <tr key={st.uid}>
                                    <td className="py-1.5 px-3 font-bold text-light-on-surface">{st.name}</td>
                                    <td className="py-1.5 px-3 font-mono text-light-success font-semibold">{st.username}</td>
                                    <td className="py-1.5 px-3 font-mono text-light-on-surface-variant">{st.initialPassword}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {importResult.errors.length > 0 && (
                          <div className="text-xs text-on-warning-container space-y-1">
                            <p className="font-bold">Lỗi ({importResult.errors.length}):</p>
                            <ul className="list-disc list-inside">
                              {importResult.errors.map((err, idx) => (
                                <li key={idx}>{err}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {resolvedImportPreview.length > 0 && !importResult && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-light-on-surface">
                          <span>Xem trước ({resolvedImportPreview.length} học sinh)</span>
                        </div>
                        <div className="border border-light-outline-variant overflow-hidden max-h-56 overflow-y-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-light-surface text-light-on-surface-variant border-b border-light-outline-variant sticky top-0">
                              <tr>
                                <th className="py-2 px-3">STT</th>
                                <th className="py-2 px-3">Họ và tên</th>
                                <th className="py-2 px-3">Ngày sinh</th>
                                <th className="py-2 px-3">Username</th>
                                <th className="py-2 px-3">Mật khẩu</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-light-outline-variant">
                              {resolvedImportPreview.map((item, idx) => (
                                <tr key={idx} className="hover:bg-light-surface">
                                  <td className="py-1.5 px-3 font-mono text-light-on-surface-variant">{idx + 1}</td>
                                  <td className="py-1.5 px-3 font-bold text-light-on-surface">{item.name || "—"}</td>
                                  <td className="py-1.5 px-3 font-mono text-light-on-surface-variant">{item.dob || "—"}</td>
                                  <td className="py-1.5 px-3 font-mono text-light-success font-semibold">{item.username}</td>
                                  <td className="py-1.5 px-3 font-mono text-light-on-surface-variant">{item.password}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setShowAddStudentModal(false)}
                        className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                      >
                        Đóng
                      </button>
                      {resolvedImportPreview.length > 0 && !importResult && (
                        <button
                          type="button"
                          onClick={handleConfirmClassImport}
                          disabled={importLoading}
                          className="px-5 py-2 bg-light-success hover:bg-light-success-hover text-light-on-success font-bold text-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          {importLoading && (
                            <span className="material-symbols-outlined text-[16px] animate-spin">sync</span>
                          )}
                          {importLoading ? "Đang lưu..." : `Lưu ${resolvedImportPreview.length} học sinh`}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 1: THÊM TRỰC TIẾP */}
                {addStudentTab === "manual" && (
                  <form onSubmit={handleManualAddStudent} className="space-y-4">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Họ và tên học sinh <span className="text-light-error">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        autoFocus
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Văn An"
                        className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-label-md font-bold text-light-on-surface mb-1">
                          Ngày sinh
                        </label>
                        <input
                          type="text"
                          value={manualDob}
                          onChange={(e) => setManualDob(e.target.value)}
                          placeholder="15/08/2008"
                          className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                        />
                      </div>

                      <div>
                        <label className="block text-label-md font-bold text-light-on-surface mb-1">
                          Mã học sinh
                        </label>
                        <input
                          type="text"
                          value={manualCode}
                          onChange={(e) => setManualCode(e.target.value)}
                          placeholder="HS001"
                          className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Email (tùy chọn)
                      </label>
                      <input
                        type="email"
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="Tự động tạo theo username nếu để trống"
                        className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                      />
                    </div>

                    <div className="p-3 bg-action-add-container grid grid-cols-2 text-xs text-on-action-add-container">
                      <div>
                        Username: <span className="font-mono font-bold">{previewManualUsername}</span>
                      </div>
                      <div>
                        Mật khẩu: <span className="font-mono font-bold">{previewManualPassword}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setShowAddStudentModal(false)}
                        className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingAction}
                        className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs disabled:opacity-50 cursor-pointer"
                      >
                        {savingAction ? "Đang thêm..." : "Thêm vào lớp"}
                      </button>
                    </div>
                  </form>
                )}

                {/* TAB 2: TÌM TÀI KHOẢN ĐÃ CÓ (GÁN THÊM LỚP) */}
                {addStudentTab === "search" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Tìm theo Username, Mã HS hoặc Email
                      </label>
                      <div className="relative">
                        <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2">
                          search
                        </span>
                        <input
                          type="text"
                          value={userSearchTerm}
                          onChange={(e) => handleSearchRegisteredUsers(e.target.value)}
                          placeholder="Nhập username, mã HS hoặc email..."
                          className="w-full pl-9 pr-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                        />
                      </div>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-2 border border-light-outline-variant p-2 bg-light-surface">
                      {searchingUsers ? (
                        <p className="text-center text-xs text-light-on-surface-variant py-4">Đang tìm kiếm...</p>
                      ) : userSearchResults.length === 0 ? (
                        <p className="text-center text-xs text-light-on-surface-variant py-4">
                          {userSearchTerm ? "Không tìm thấy tài khoản phù hợp." : "Nhập username hoặc mã HS để gán thêm lớp"}
                        </p>
                      ) : (
                        userSearchResults.map((usr) => {
                          const isAlreadyIn = students.some((s) => s.studentId === usr.uid);
                          return (
                            <div
                              key={usr.uid}
                              className="p-3 bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-3"
                            >
                              <div>
                                <span className="font-bold text-xs text-light-on-surface block">{usr.name}</span>
                                <div className="flex items-center gap-2 text-xs text-light-on-surface-variant mt-0.5">
                                  {usr.username && (
                                    <span className="font-mono bg-action-add-container text-on-action-add-container px-1.5 py-0.5 font-semibold text-xs">
                                      {usr.username}
                                    </span>
                                  )}
                                  {usr.studentCode && (
                                    <span className="font-mono bg-light-surface border border-light-outline-variant text-light-on-surface px-1.5 py-0.5 font-semibold text-xs">
                                      {usr.studentCode}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {isAlreadyIn ? (
                                <span className="text-xs font-bold text-on-success-container bg-light-success-container px-2.5 py-1">
                                  Đã trong lớp
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAddExistingUser(usr)}
                                  disabled={savingAction}
                                  className="px-3 py-1.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs transition-colors cursor-pointer"
                                >
                                  + Gán vào lớp
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: NHẬP DANH SÁCH NHANH */}
                {addStudentTab === "batch" && (
                  <form onSubmit={handleBatchAddStudents} className="space-y-4">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Dán danh sách học sinh (Mỗi dòng 1 học sinh)
                      </label>
                      <textarea
                        rows={6}
                        required
                        value={batchText}
                        onChange={(e) => setBatchText(e.target.value)}
                        placeholder={`Nguyễn Văn An, 15/08/2008, HS01\nTrần Thị Bình, 22/11/2008, HS02\nLê Hoàng Cường, 04/05/2008`}
                        className="w-full px-3.5 py-2.5 border border-light-outline-variant bg-light-surface text-xs font-mono focus:outline-none focus:border-light-primary"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setShowAddStudentModal(false)}
                        className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingAction}
                        className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs disabled:opacity-50 cursor-pointer"
                      >
                        {savingAction ? "Đang xử lý..." : "Nhập hàng loạt"}
                      </button>
                    </div>
                  </form>
                )}
                </div>
              </div>
            </div>
          )}

          {/* ================= MODAL SỬA THÔNG TIN HỌC SINH ================= */}
          {showEditStudentModal && editingStudent && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-lg">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Sửa thông tin học sinh
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowEditStudentModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                <form onSubmit={handleUpdateStudent} className="space-y-4">
                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Họ và tên học sinh <span className="text-light-error">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={editStudentName}
                      onChange={(e) => setEditStudentName(e.target.value)}
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={editStudentEmail}
                        onChange={(e) => setEditStudentEmail(e.target.value)}
                        className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-label-md font-bold text-light-on-surface mb-1">
                        Mã học sinh / MSSV
                      </label>
                      <input
                        type="text"
                        value={editStudentCode}
                        onChange={(e) => setEditStudentCode(e.target.value)}
                        className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => setShowEditStudentModal(false)}
                      className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="px-5 py-2 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-bold text-xs disabled:opacity-50 cursor-pointer"
                    >
                      {savingAction ? "Đang lưu..." : "Cập nhật"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= DROP MENU THAO TÁC (FIXED TRÁNH CLIP BẢNG) ================= */}
          {actionMenuOpen && actionMenuPos && (
            <div
              ref={actionMenuRef}
              style={{ top: actionMenuPos.top, right: actionMenuPos.right }}
              className="fixed w-56 bg-light-surface-container-lowest border border-light-outline-variant shadow-sm z-50 rounded-none text-left"
            >
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((prev) => {
                    const next = !prev;
                    if (!next) setSelectedStudentIds(new Set());
                    return next;
                  });
                  setActionMenuOpen(false);
                }}
                className="w-full px-3.5 py-2.5 text-xs font-bold text-light-on-surface hover:bg-light-surface flex items-center justify-between border-b border-light-outline-variant cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-action-add">
                    check_box
                  </span>
                  <span>{selectionMode ? "Tắt chế độ chọn" : "Chọn"}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectionMode(true);
                  setSelectedStudentIds(
                    new Set(filteredStudents.map((s) => s.studentId))
                  );
                }}
                className="w-full px-3.5 py-2.5 text-xs font-bold text-light-on-surface hover:bg-light-surface flex items-center justify-between border-b border-light-outline-variant cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-action-add">
                    select_all
                  </span>
                  <span>Chọn tất cả</span>
                </span>
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {filteredStudents.length}
                </span>
              </button>

              {selectedStudentIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleOpenDeleteSelected}
                  className="w-full px-3.5 py-2.5 text-xs font-bold bg-light-error text-light-on-error hover:opacity-90 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px]">
                      delete
                    </span>
                    <span>Xóa khỏi lớp</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {selectedStudentIds.size}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* ================= MODAL XÁC NHẬN XÓA HỌC SINH KHỎI LỚP ================= */}
          {deleteConfirmModal.open && activeClass && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md rounded-none">
                <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Xác nhận xóa học sinh
                  </h3>
                  <button
                    type="button"
                    disabled={deletingStudents}
                    onClick={() =>
                      setDeleteConfirmModal({ open: false, studentsToRemove: [] })
                    }
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                <div className="p-gutter-lg space-y-3">
                  <div className="p-gutter-md bg-light-error-container text-on-error-container border border-light-error flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-[20px] shrink-0">
                      warning
                    </span>
                    <div className="text-body-sm font-medium">
                      {deleteConfirmModal.studentsToRemove.length === 1 ? (
                        <span>
                          Bạn có chắc chắn muốn xóa học sinh{" "}
                          <strong className="font-bold">
                            {deleteConfirmModal.studentsToRemove[0].studentName}
                          </strong>{" "}
                          ra khỏi lớp{" "}
                          <strong className="font-bold">{activeClass.name}</strong>?
                        </span>
                      ) : (
                        <span>
                          Bạn có chắc chắn muốn xóa{" "}
                          <strong className="font-mono font-bold tabular-nums">
                            {deleteConfirmModal.studentsToRemove.length}
                          </strong>{" "}
                          học sinh đã chọn ra khỏi lớp{" "}
                          <strong className="font-bold">{activeClass.name}</strong>?
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex items-center justify-end gap-2 bg-light-surface">
                  <button
                    type="button"
                    disabled={deletingStudents}
                    onClick={() =>
                      setDeleteConfirmModal({ open: false, studentsToRemove: [] })
                    }
                    className="px-4 py-2 text-xs font-bold text-light-on-surface border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container rounded-none cursor-pointer disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={deletingStudents}
                    onClick={handleConfirmDeleteStudents}
                    className="px-4 py-2 bg-light-error hover:opacity-90 text-light-on-error font-bold text-xs rounded-none inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    <span>
                      {deletingStudents
                        ? "Đang xóa..."
                        : `Chắc chắn xóa (${deleteConfirmModal.studentsToRemove.length})`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================= TOAST THÔNG BÁO BÊN PHẢI ================= */}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`fixed top-20 right-4 z-50 min-w-[280px] max-w-sm p-gutter-md border shadow-sm rounded-none flex items-center justify-between gap-3 ${
                toast.type === "success"
                  ? "bg-light-success-container border-light-success text-on-success-container"
                  : "bg-light-error-container border-light-error text-on-error-container"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-[20px] shrink-0">
                  {toast.type === "success" ? "check_circle" : "error"}
                </span>
                <span className="text-xs font-bold leading-snug">{toast.message}</span>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => setToast(null)}
                className="p-1 hover:opacity-70 shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
