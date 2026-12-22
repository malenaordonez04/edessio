import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import axios from "axios";
import { useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";

import { MdFavorite } from "react-icons/md";

import type { Tutor } from "../types";
import { type RootState } from "../app/store";

import Modal from "../components/Modal";
import EditProfileForm from "../components/EditProfileForm";
import Alert from "../components/Alert";

import ProfileSettings from "../components/profile/ProfileSettings";
import ProfileSidebar from "../components/profile/ProfileSidebar";
import PlaceholderView from "../components/profile/PlaceholderView";
import ChatTab from "../components/ChatTab";
import AvailabilityTab from "../components/profile/AvailabilityTab";
import AgendaTab from "../components/profile/AgendaTab";
import DashboardTab from "../components/profile/DashboardTab";
import CvUploadCard from "../components/profile/CvUploadCard";
import { API_BASE_URL } from "../config/api";

const ProfilePage = () => {
    const { token, user: authUser } = useSelector((state: RootState) => state.auth);
    const [searchParams, setSearchParams] = useSearchParams();
    const tabFromUrl = searchParams.get("tab");

    const [profile, setProfile] = useState<Tutor | null>(null);
    const [loading, setLoading] = useState(true);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isAlertVisible, setIsAlertVisible] = useState(true);
    const [unreadBookingsCount, setUnreadBookingsCount] = useState(0);

    const [activeTab, setActiveTab] = useState(() => {
        if (tabFromUrl) return tabFromUrl;
        return localStorage.getItem("activeChatContact") || localStorage.getItem("activeChatTutorId")
            ? "messages"
            : "dashboard";
    });

    const activeTabRef = useRef(activeTab);
    useEffect(() => {
        activeTabRef.current = activeTab;
    }, [activeTab]);

    useEffect(() => {
        if (tabFromUrl) {
            setActiveTab(tabFromUrl);
        }
    }, [tabFromUrl]);

    const fetchUnreadCount = useCallback(async () => {
        if (!token || !authUser) return;
        try {
            const res = await axios.get(API_BASE_URL + "/api/bookings/my-bookings", {
                headers: { Authorization: `Bearer ${token}` }
            });
            const isTutor = authUser.role === "tutor";
            const unread = Array.isArray(res.data)
                ? res.data.filter((b: any) => (isTutor ? !b.seenByTutor : !b.seenByStudent)).length
                : 0;
            setUnreadBookingsCount(unread);
        } catch (error) {
            console.error("Error al contar notificaciones:", error);
        }
    }, [token, authUser]);

    useEffect(() => {
        fetchUnreadCount();
    }, [fetchUnreadCount]);

    const currentUserId = String((authUser as any)?._id || (authUser as any)?.id || profile?._id || "");

    useEffect(() => {
        if (!token || !currentUserId) return;

        const socket = io(API_BASE_URL);
        socket.on("connect", () => {
            socket.emit("register", currentUserId);
        });

        socket.on("booking_updated", () => {
            if (activeTabRef.current !== "agenda") {
                fetchUnreadCount();
            }
        });

        return () => {
            socket.disconnect();
        };
    }, [token, currentUserId, fetchUnreadCount]);

    const handleBookingsSeen = useCallback(() => {
        setUnreadBookingsCount(0);
        window.dispatchEvent(new Event("bookings_seen"));
    }, []);

    const fetchProfile = async () => {
        if (!token) return;
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } };
            const response = await axios.get(API_BASE_URL + "/api/profile", config);
            setProfile(response.data);
        } catch (error) {
            console.error("Error al cargar el perfil", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchProfile();
    }, [token]);

    const isProfileIncomplete = useMemo(() => {
        if (!profile) return false;

        const hasNoBioOrPicture = !profile.bio || !profile.profilePicture;
        const isTutorWithNoSubjects =
            authUser?.role === "tutor" && (!profile.subjects || profile.subjects.length === 0);

        return hasNoBioOrPicture || isTutorWithNoSubjects;
    }, [profile, authUser]);

    if (loading) return <div className="text-center mt-10">Cargando perfil...</div>;
    if (!profile) return <div className="text-center mt-10">No se pudo cargar el perfil.</div>;

    const handleTabChange: React.Dispatch<React.SetStateAction<string>> = (value) => {
        const nextTab = typeof value === "function" ? value(activeTab) : value;
        setActiveTab(nextTab);
        setSearchParams({ tab: nextTab });
    };

    const handleProfileUdpate = (updatedUser: Tutor) => {
        // Hacemos merge para preservar cvUrl, verificationStatus y payoutInfo si PUT /api/profile no los devuelve
        setProfile((prev) => (prev ? { ...prev, ...updatedUser } : updatedUser));
        setIsModalOpen(false);
    };

    return (
        <div className="px-4 py-8">
            {isProfileIncomplete && isAlertVisible && (
                <div className="mb-6">
                    <Alert
                        message={
                            authUser?.role === "tutor"
                                ? "Añadir una biografía, foto y tus materias va a ayudar a que los estudiantes te encuentren."
                                : "Añadir una biografía y una foto de perfil va a hacer que tu perfil se vea mejor."
                        }
                        onDismiss={() => setIsAlertVisible(false)}
                    />
                </div>
            )}

            <div className="flex flex-col lg:flex-row gap-8">
                <ProfileSidebar
                    activeTab={activeTab}
                    setActiveTab={handleTabChange}
                    userRole={authUser?.role as "student" | "tutor" | undefined}
                    unreadBookingsCount={unreadBookingsCount}
                />

                <main className="flex-grow">
                    <div className="transition-opacity duration-300 ease-in-out">
                        {activeTab === "profile" && (
                            <div className="space-y-6">
                                <ProfileSettings
                                    profile={profile}
                                    userRole={authUser?.role as "student" | "tutor" | undefined}
                                    onEditClick={() => setIsModalOpen(true)}
                                    onPayoutUpdated={(payoutInfo) =>
                                        setProfile((prev) => (prev ? { ...prev, payoutInfo } : prev))
                                    }
                                />

                                {authUser?.role === "tutor" && (
                                    <CvUploadCard
                                        cvUrl={profile.cvUrl}
                                        verificationStatus={profile.verificationStatus}
                                        onUploaded={({ cvUrl, verificationStatus }) =>
                                            setProfile((prev) =>
                                                prev ? { ...prev, cvUrl, verificationStatus } : prev
                                            )
                                        }
                                    />
                                )}
                            </div>
                        )}

                        {activeTab === "dashboard" && <DashboardTab setActiveTab={handleTabChange} />}

                        {activeTab === "agenda" && (
                            <AgendaTab
                                onBookingsSeen={handleBookingsSeen}
                                setActiveTab={handleTabChange}
                            />
                        )}

                        {activeTab === "availability" && <AvailabilityTab tutorId={profile._id} />}

                        {activeTab === "messages" && <ChatTab currentUserId={profile._id} />}

                        {activeTab === "favorites" && (
                            <PlaceholderView
                                title="Favoritos"
                                icon={MdFavorite}
                                message="Los profesores que guardes aparecerán en esta lista."
                            />
                        )}
                    </div>
                </main>
            </div>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)}>
                <EditProfileForm
                    onClose={() => setIsModalOpen(false)}
                    onProfileUpdate={handleProfileUdpate}
                    currentProfile={profile!}
                />
            </Modal>
        </div>
    );
};

export default ProfilePage;